"""Flask REST API backend for the Sports Talent Discovery Platform."""

from datetime import date, datetime
import json
import os
import re
import sqlite3
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS

try:
    from .database import generate_next_id, get_connection, init_db, is_email_taken
except ImportError:
    from database import generate_next_id, get_connection, init_db, is_email_taken


VALID_GENDERS = ("Male", "Female", "Other")
VALID_SPORTS = (
    "Cricket",
    "Football",
    "Basketball",
    "Volleyball",
    "Badminton",
    "Athletics",
    "Hockey",
    "Kabaddi",
    "Other Sports",
)
VALID_LEVELS = ("Beginner", "Intermediate", "Advanced", "Professional")
VALID_AGE_GROUPS = (
    "Under 14",
    "Under 17",
    "Under 19",
    "20+ Senior",
    "All Age Groups",
)
VALID_INVITATION_STATUSES = ("Pending", "Accepted", "Rejected")

EMAIL_REGEX = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
MOBILE_STRIP_REGEX = re.compile(r"[\s\-()+]")
MOBILE_DIGITS_REGEX = re.compile(r"^\d{10,15}$")


# ---------------------------------------------------------------------------
# General Helpers
# ---------------------------------------------------------------------------

def error_response(message, status_code, details=None):
    """Build a consistent JSON error payload."""
    payload = {"error": message}
    if details is not None:
        payload["details"] = details
    return jsonify(payload), status_code


def parse_json_body():
    """Parse and validate that the request body is a JSON object."""
    data = request.get_json(silent=True)
    if data is None or not isinstance(data, dict):
        return None, error_response(
            "Invalid or missing JSON request body. Expected a JSON object.", 400
        )
    return data, None


def pick_field(data, camel_key, snake_key=None, default=None):
    """Read a field using camelCase (frontend format) with optional snake_case fallback."""
    if camel_key in data:
        return data[camel_key]
    if snake_key and snake_key in data:
        return data[snake_key]
    return default


def clean_text(value):
    """Convert a value to a stripped string when it is a string, otherwise None."""
    if value is None:
        return ""
    if not isinstance(value, str):
        return None
    return value.strip()


def parse_number(value):
    """Parse an int/float (excluding booleans) from JSON input."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str) and value.strip() != "":
        try:
            return float(value.strip())
        except ValueError:
            return None
    return None


def compute_initials(full_name):
    """Match frontend initials derivation from a full name."""
    parts = [p for p in str(full_name or "").strip().split() if p]
    if not parts:
        return "ST"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def parse_date_string(date_str, field_label):
    """Validate YYYY-MM-DD format and return a date object."""
    if not isinstance(date_str, str) or not date_str.strip():
        return None, f"{field_label} is required (YYYY-MM-DD)."
    try:
        parsed = datetime.strptime(date_str.strip(), "%Y-%m-%d").date()
        return parsed, None
    except ValueError:
        return None, f"{field_label} must be a valid date in YYYY-MM-DD format."


def calculate_age(dob_date):
    """Calculate full years of age from a birth date."""
    today = date.today()
    age = today.year - dob_date.year
    if (today.month, today.day) < (dob_date.month, dob_date.day):
        age -= 1
    return age


# ---------------------------------------------------------------------------
# Serializers (SQLite Row -> Frontend-Compatible JSON)
# ---------------------------------------------------------------------------

def serialize_athlete(row):
    """Convert an athletes table row into a JSON-serializable dictionary."""
    try:
        skills = json.loads(row["skills"]) if row["skills"] else []
        if not isinstance(skills, list):
            skills = []
    except (ValueError, TypeError):
        skills = []

    exp_val = row["experience_years"]
    if isinstance(exp_val, float) and exp_val.is_integer():
        exp_val = int(exp_val)

    return {
        "id": row["id"],
        "fullName": row["full_name"],
        "initials": row["initials"],
        "dob": row["dob"],
        "age": row["age"],
        "gender": row["gender"],
        "email": row["email"],
        "mobile": row["mobile"],
        "city": row["city"],
        "state": row["state"],
        "location": row["location"],
        "primarySport": row["primary_sport"],
        "secondarySport": row["secondary_sport"],
        "playingPosition": row["playing_position"],
        "experienceYears": exp_val,
        "playingLevel": row["playing_level"],
        "academy": row["academy"],
        "height": row["height"],
        "weight": row["weight"],
        "personalBest": row["personal_best"],
        "skills": skills,
        "achievements": row["achievements"],
        "bio": row["bio"],
        "photoUrl": row["photo_url"],
        "videoName": row["video_name"],
        "videoSizeKb": row["video_size_kb"],
        "rating": row["rating"],
        "featured": bool(row["featured"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def serialize_coach(row):
    """Convert a coaches table row into a JSON-serializable dictionary."""
    exp_val = row["experience_years"]
    if isinstance(exp_val, float) and exp_val.is_integer():
        exp_val = int(exp_val)

    return {
        "id": row["id"],
        "fullName": row["full_name"],
        "initials": row["initials"],
        "dob": row["dob"],
        "gender": row["gender"],
        "email": row["email"],
        "mobile": row["mobile"],
        "city": row["city"],
        "state": row["state"],
        "primarySport": row["primary_sport"],
        "secondarySport": row["secondary_sport"],
        "experienceYears": exp_val,
        "certification": row["certification"],
        "issuingOrg": row["issuing_org"],
        "currentAcademy": row["current_academy"],
        "previousExperience": row["previous_experience"],
        "coachingLevel": row["coaching_level"],
        "bio": row["bio"],
        "preferredAgeGroup": row["preferred_age_group"],
        "preferredLocation": row["preferred_location"],
        "achievements": row["achievements"],
        "documentName": row["document_name"],
        "photoUrl": row["photo_url"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def serialize_shortlist(row):
    """Convert a shortlists table row into a JSON-serializable dictionary."""
    return {
        "id": row["id"],
        "coachId": row["coach_id"],
        "athleteId": row["athlete_id"],
        "shortlistedAt": row["shortlisted_at"],
    }


def serialize_invitation(row):
    """Convert a trial_invitations table row into a JSON-serializable dictionary."""
    return {
        "id": row["id"],
        "athleteId": row["athlete_id"],
        "coachId": row["coach_id"],
        "sport": row["sport"],
        "trialDate": row["trial_date"],
        "trialLocation": row["trial_location"],
        "message": row["message"],
        "status": row["status"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


# ---------------------------------------------------------------------------
# Validation Helpers
# ---------------------------------------------------------------------------

def validate_personal_info(conn, data, min_age, max_age, exclude_id=None):
    """Validate personal fields shared by both athletes and coaches."""
    errors = {}
    conflict = False

    full_name = clean_text(pick_field(data, "fullName", "full_name"))
    if full_name is None or len(full_name) < 2:
        errors["fullName"] = "Full name is required and must be at least 2 characters."

    dob_raw = pick_field(data, "dob")
    dob_date, dob_err = parse_date_string(dob_raw, "Date of birth")
    age = None
    if dob_err:
        errors["dob"] = dob_err
    else:
        age = calculate_age(dob_date)
        if age < min_age or age > max_age:
            if min_age == 18:
                errors["dob"] = "Coach must be at least 18 years old."
            else:
                errors["dob"] = f"Age derived from date of birth must be between {min_age} and {max_age}."

    gender = clean_text(pick_field(data, "gender"))
    if gender not in VALID_GENDERS:
        errors["gender"] = f"Gender must be one of: {', '.join(VALID_GENDERS)}."

    email = clean_text(pick_field(data, "email"))
    if not email:
        errors["email"] = "Email address is required."
    elif not EMAIL_REGEX.match(email):
        errors["email"] = "Please provide a valid email address."
    elif is_email_taken(conn, email, exclude_id=exclude_id):
        errors["email"] = "This email is already registered on the platform."
        conflict = True

    mobile = clean_text(pick_field(data, "mobile"))
    if not mobile:
        errors["mobile"] = "Mobile number is required."
    else:
        digits_only = MOBILE_STRIP_REGEX.sub("", mobile)
        if not MOBILE_DIGITS_REGEX.match(digits_only):
            errors["mobile"] = "Mobile number must contain 10 to 15 digits."

    city = clean_text(pick_field(data, "city"))
    if not city:
        errors["city"] = "City is required."

    state = clean_text(pick_field(data, "state"))
    if not state:
        errors["state"] = "State is required."

    cleaned = {
        "full_name": full_name,
        "initials": compute_initials(full_name),
        "dob": dob_date.isoformat() if dob_date else "",
        "age": age,
        "gender": gender,
        "email": email,
        "mobile": mobile,
        "city": city,
        "state": state,
    }
    return cleaned, errors, conflict


def validate_athlete_payload(conn, data, is_update=False, exclude_id=None):
    """Validate incoming athlete payload for POST and PUT."""
    cleaned, errors, conflict = validate_personal_info(
        conn, data, min_age=5, max_age=60, exclude_id=exclude_id
    )

    primary_sport = clean_text(pick_field(data, "primarySport", "primary_sport"))
    if primary_sport not in VALID_SPORTS:
        errors["primarySport"] = f"Primary sport must be one of: {', '.join(VALID_SPORTS)}."

    secondary_sport = clean_text(pick_field(data, "secondarySport", "secondary_sport", ""))
    if secondary_sport is None:
        errors["secondarySport"] = "Secondary sport must be a string."
    elif secondary_sport != "" and secondary_sport not in VALID_SPORTS:
        errors["secondarySport"] = f"Secondary sport must be empty or one of: {', '.join(VALID_SPORTS)}."

    playing_position = clean_text(pick_field(data, "playingPosition", "playing_position"))
    if not playing_position:
        errors["playingPosition"] = "Playing position is required."

    exp_raw = pick_field(data, "experienceYears", "experience_years")
    exp_years = parse_number(exp_raw)
    if exp_years is None or exp_years < 0 or exp_years > 40:
        errors["experienceYears"] = "Experience in years must be a number between 0 and 40."

    playing_level = clean_text(pick_field(data, "playingLevel", "playing_level"))
    if playing_level not in VALID_LEVELS:
        errors["playingLevel"] = f"Playing level must be one of: {', '.join(VALID_LEVELS)}."

    academy_raw = pick_field(data, "academy", default="")
    academy = clean_text(academy_raw)
    if academy is None:
        errors["academy"] = "Academy must be a string."
    elif academy == "":
        academy = "Independent Athlete"

    height = clean_text(pick_field(data, "height"))
    if not height:
        errors["height"] = "Height is required."

    weight = clean_text(pick_field(data, "weight"))
    if not weight:
        errors["weight"] = "Weight is required."

    personal_best = clean_text(pick_field(data, "personalBest", "personal_best"))
    if not personal_best:
        errors["personalBest"] = "Personal best or performance statistics are required."

    achievements = clean_text(pick_field(data, "achievements"))
    if not achievements:
        errors["achievements"] = "Achievements and awards are required."

    bio = clean_text(pick_field(data, "bio"))
    if bio is None or len(bio) < 10:
        errors["bio"] = "Biography is required and must be at least 10 characters."

    skills_raw = pick_field(data, "skills")
    if skills_raw is None:
        skills = (
            [playing_position, playing_level, personal_best[:26]]
            if playing_position and playing_level and personal_best
            else []
        )
    elif isinstance(skills_raw, list) and all(isinstance(s, str) and s.strip() for s in skills_raw):
        skills = [s.strip() for s in skills_raw]
    else:
        errors["skills"] = "Skills must be an array of non-empty strings."
        skills = []

    photo_url = clean_text(pick_field(data, "photoUrl", "photo_url", ""))
    if photo_url is None:
        errors["photoUrl"] = "photoUrl must be a string."

    video_name = clean_text(pick_field(data, "videoName", "video_name", ""))
    if video_name is None:
        errors["videoName"] = "videoName must be a string."

    video_size_raw = pick_field(data, "videoSizeKb", "video_size_kb", 0)
    if isinstance(video_size_raw, bool) or not isinstance(video_size_raw, int) or video_size_raw < 0:
        errors["videoSizeKb"] = "videoSizeKb must be a non-negative integer."
        video_size_kb = 0
    else:
        video_size_kb = video_size_raw

    rating = clean_text(
        pick_field(data, "rating", default="Updated Profile" if is_update else "New Talent")
    )
    if rating is None or rating == "":
        if rating is None:
            errors["rating"] = "rating must be a string."
        else:
            rating = "Updated Profile" if is_update else "New Talent"

    featured_raw = pick_field(data, "featured", default=True)
    if not isinstance(featured_raw, bool):
        errors["featured"] = "featured must be a boolean."
        featured = 1
    else:
        featured = 1 if featured_raw else 0

    cleaned.update(
        {
            "location": f"{cleaned['city']}, {cleaned['state']}" if cleaned["city"] and cleaned["state"] else "",
            "primary_sport": primary_sport,
            "secondary_sport": secondary_sport if secondary_sport is not None else "",
            "playing_position": playing_position,
            "experience_years": exp_years,
            "playing_level": playing_level,
            "academy": academy,
            "height": height,
            "weight": weight,
            "personal_best": personal_best,
            "skills": json.dumps(skills),
            "achievements": achievements,
            "bio": bio,
            "photo_url": photo_url if photo_url is not None else "",
            "video_name": video_name if video_name is not None else "",
            "video_size_kb": video_size_kb,
            "rating": rating,
            "featured": featured,
        }
    )
    return cleaned, errors, conflict


def validate_coach_payload(conn, data, exclude_id=None):
    """Validate incoming coach payload for POST and PUT."""
    cleaned, errors, conflict = validate_personal_info(
        conn, data, min_age=18, max_age=85, exclude_id=exclude_id
    )

    primary_sport = clean_text(pick_field(data, "primarySport", "primary_sport"))
    if primary_sport not in VALID_SPORTS:
        errors["primarySport"] = f"Primary sport must be one of: {', '.join(VALID_SPORTS)}."

    secondary_sport = clean_text(pick_field(data, "secondarySport", "secondary_sport", ""))
    if secondary_sport is None:
        errors["secondarySport"] = "Secondary sport must be a string."
    elif secondary_sport != "" and secondary_sport not in VALID_SPORTS:
        errors["secondarySport"] = f"Secondary sport must be empty or one of: {', '.join(VALID_SPORTS)}."

    exp_raw = pick_field(data, "experienceYears", "experience_years")
    exp_years = parse_number(exp_raw)
    if exp_years is None or exp_years < 0 or exp_years > 60:
        errors["experienceYears"] = "Coaching experience in years must be a number between 0 and 60."

    coaching_level = clean_text(pick_field(data, "coachingLevel", "coaching_level"))
    if coaching_level not in VALID_LEVELS:
        errors["coachingLevel"] = f"Coaching level must be one of: {', '.join(VALID_LEVELS)}."

    certification = clean_text(pick_field(data, "certification"))
    if not certification:
        errors["certification"] = "Coaching certification is required."

    issuing_org = clean_text(pick_field(data, "issuingOrg", "issuing_org"))
    if not issuing_org:
        errors["issuingOrg"] = "Certification issuing organization is required."

    current_academy = clean_text(pick_field(data, "currentAcademy", "current_academy"))
    if not current_academy:
        errors["currentAcademy"] = "Current academy, club, or organization is required."

    previous_experience = clean_text(pick_field(data, "previousExperience", "previous_experience"))
    if not previous_experience:
        errors["previousExperience"] = "Previous coaching experience is required."

    bio = clean_text(pick_field(data, "bio"))
    if bio is None or len(bio) < 10:
        errors["bio"] = "Professional biography is required and must be at least 10 characters."

    preferred_age_group = clean_text(pick_field(data, "preferredAgeGroup", "preferred_age_group"))
    if preferred_age_group not in VALID_AGE_GROUPS:
        errors["preferredAgeGroup"] = f"Preferred age group must be one of: {', '.join(VALID_AGE_GROUPS)}."

    preferred_location = clean_text(pick_field(data, "preferredLocation", "preferred_location"))
    if not preferred_location:
        errors["preferredLocation"] = "Preferred coaching location is required."

    achievements = clean_text(pick_field(data, "achievements"))
    if not achievements:
        errors["achievements"] = "Coaching achievements are required."

    doc_name = clean_text(pick_field(data, "documentName", "document_name", "Not attached"))
    if doc_name is None:
        errors["documentName"] = "documentName must be a string."
    elif doc_name == "":
        doc_name = "Not attached"

    photo_url = clean_text(pick_field(data, "photoUrl", "photo_url", ""))
    if photo_url is None:
        errors["photoUrl"] = "photoUrl must be a string."

    cleaned.update(
        {
            "primary_sport": primary_sport,
            "secondary_sport": secondary_sport if secondary_sport is not None else "",
            "experience_years": exp_years,
            "certification": certification,
            "issuing_org": issuing_org,
            "current_academy": current_academy,
            "previous_experience": previous_experience,
            "coaching_level": coaching_level,
            "bio": bio,
            "preferred_age_group": preferred_age_group,
            "preferred_location": preferred_location,
            "achievements": achievements,
            "document_name": doc_name,
            "photo_url": photo_url if photo_url is not None else "",
        }
    )
    return cleaned, errors, conflict


# ---------------------------------------------------------------------------
# Flask Application Factory
# ---------------------------------------------------------------------------

def create_app():
    """Create and configure the Flask application and initialize SQLite."""
    app = Flask(__name__)
    CORS(app)

    init_db()

    # -----------------------------------------------------------------------
    # Health Check
    # -----------------------------------------------------------------------

    @app.route("/api/health", methods=["GET"])
    def health_check():
        conn = None
        try:
            conn = get_connection()
            conn.execute("SELECT 1").fetchone()
            return jsonify(
                {
                    "status": "ok",
                    "message": "Sports Talent Discovery Platform backend is running.",
                    "database": "connected",
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response(
                "Database connection check failed.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()

    # -----------------------------------------------------------------------
    # Athletes Endpoints
    # -----------------------------------------------------------------------

    @app.route("/api/athletes", methods=["GET"])
    def get_athletes():
        sport = (request.args.get("sport") or "").strip()
        age_range = (request.args.get("ageRange") or "").strip()
        gender = (request.args.get("gender") or "").strip()
        state = (request.args.get("state") or "").strip()
        city = (request.args.get("city") or "").strip()
        experience = (request.args.get("experience") or "").strip()
        level = (request.args.get("level") or "").strip()
        featured = (request.args.get("featured") or "").strip().lower()
        search = (request.args.get("search") or "").strip().lower()

        conditions = []
        params = []

        if sport and sport != "All":
            conditions.append("(primary_sport = ? OR secondary_sport = ?)")
            params.extend([sport, sport])

        if age_range and age_range != "All":
            if age_range == "U17":
                conditions.append("age < 17")
            elif age_range == "17-19":
                conditions.append("age BETWEEN 17 AND 19")
            elif age_range == "20+":
                conditions.append("age >= 20")

        if gender and gender != "All":
            conditions.append("gender = ?")
            params.append(gender)

        if state and state != "All":
            conditions.append("state = ?")
            params.append(state)

        if city:
            conditions.append("LOWER(city) LIKE ?")
            params.append(f"%{city.lower()}%")

        if experience and experience != "All":
            if experience == "0-2":
                conditions.append("experience_years <= 2")
            elif experience == "3-5":
                conditions.append("experience_years >= 3 AND experience_years <= 5")
            elif experience == "6+":
                conditions.append("experience_years >= 6")

        if level and level != "All":
            conditions.append("playing_level = ?")
            params.append(level)

        if featured in ("true", "1"):
            conditions.append("featured = 1")
        elif featured in ("false", "0"):
            conditions.append("featured = 0")

        if search:
            like_term = f"%{search}%"
            conditions.append(
                "("
                "LOWER(full_name) LIKE ? OR "
                "LOWER(primary_sport) LIKE ? OR "
                "LOWER(secondary_sport) LIKE ? OR "
                "LOWER(location) LIKE ? OR "
                "LOWER(city) LIKE ? OR "
                "LOWER(state) LIKE ? OR "
                "LOWER(playing_position) LIKE ? OR "
                "LOWER(skills) LIKE ?"
                ")"
            )
            params.extend([like_term] * 8)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        query = f"SELECT * FROM athletes {where_clause} ORDER BY created_at DESC, id DESC"

        conn = None
        try:
            conn = get_connection()
            rows = conn.execute(query, params).fetchall()
            return jsonify([serialize_athlete(row) for row in rows]), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve athletes.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/athletes/<athlete_id>", methods=["GET"])
    def get_athlete_by_id(athlete_id):
        conn = None
        try:
            conn = get_connection()
            row = conn.execute(
                "SELECT * FROM athletes WHERE id = ?", (athlete_id,)
            ).fetchone()
            if row is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)
            return jsonify(serialize_athlete(row)), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve athlete.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/athletes", methods=["POST"])
    def create_athlete():
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            cleaned, errors, conflict = validate_athlete_payload(conn, data, is_update=False)

            custom_id = clean_text(pick_field(data, "id", default=""))
            if custom_id is None:
                errors["id"] = "id must be a string."
            elif custom_id:
                existing = conn.execute(
                    "SELECT 1 FROM athletes WHERE id = ?", (custom_id,)
                ).fetchone()
                if existing is not None:
                    return error_response(
                        f"Athlete with ID '{custom_id}' already exists.", 409
                    )

            if errors:
                status = 409 if conflict and len(errors) == 1 and "email" in errors else 400
                return error_response("Athlete validation failed.", status, details=errors)

            record_id = custom_id or generate_next_id(conn, "athletes", "ATH", 1000)

            conn.execute(
                """
                INSERT INTO athletes (
                    id, full_name, initials, dob, age, gender, email, mobile,
                    city, state, location, primary_sport, secondary_sport,
                    playing_position, experience_years, playing_level, academy,
                    height, weight, personal_best, skills, achievements, bio,
                    photo_url, video_name, video_size_kb, rating, featured
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?
                )
                """,
                (
                    record_id,
                    cleaned["full_name"],
                    cleaned["initials"],
                    cleaned["dob"],
                    cleaned["age"],
                    cleaned["gender"],
                    cleaned["email"],
                    cleaned["mobile"],
                    cleaned["city"],
                    cleaned["state"],
                    cleaned["location"],
                    cleaned["primary_sport"],
                    cleaned["secondary_sport"],
                    cleaned["playing_position"],
                    cleaned["experience_years"],
                    cleaned["playing_level"],
                    cleaned["academy"],
                    cleaned["height"],
                    cleaned["weight"],
                    cleaned["personal_best"],
                    cleaned["skills"],
                    cleaned["achievements"],
                    cleaned["bio"],
                    cleaned["photo_url"],
                    cleaned["video_name"],
                    cleaned["video_size_kb"],
                    cleaned["rating"],
                    cleaned["featured"],
                ),
            )
            conn.commit()
            created = conn.execute(
                "SELECT * FROM athletes WHERE id = ?", (record_id,)
            ).fetchone()
            return jsonify(serialize_athlete(created)), 201
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while creating athlete.", 409, details=str(exc)
            )
        except sqlite3.Error as exc:
            return error_response("Failed to create athlete.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/athletes/<athlete_id>", methods=["PUT"])
    def update_athlete(athlete_id):
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT * FROM athletes WHERE id = ?", (athlete_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)

            cleaned, errors, conflict = validate_athlete_payload(
                conn, data, is_update=True, exclude_id=athlete_id
            )
            if errors:
                status = 409 if conflict and len(errors) == 1 and "email" in errors else 400
                return error_response("Athlete validation failed.", status, details=errors)

            conn.execute(
                """
                UPDATE athletes
                SET full_name = ?,
                    initials = ?,
                    dob = ?,
                    age = ?,
                    gender = ?,
                    email = ?,
                    mobile = ?,
                    city = ?,
                    state = ?,
                    location = ?,
                    primary_sport = ?,
                    secondary_sport = ?,
                    playing_position = ?,
                    experience_years = ?,
                    playing_level = ?,
                    academy = ?,
                    height = ?,
                    weight = ?,
                    personal_best = ?,
                    skills = ?,
                    achievements = ?,
                    bio = ?,
                    photo_url = ?,
                    video_name = ?,
                    video_size_kb = ?,
                    rating = ?,
                    featured = ?,
                    updated_at = datetime('now')
                WHERE id = ?
                """,
                (
                    cleaned["full_name"],
                    cleaned["initials"],
                    cleaned["dob"],
                    cleaned["age"],
                    cleaned["gender"],
                    cleaned["email"],
                    cleaned["mobile"],
                    cleaned["city"],
                    cleaned["state"],
                    cleaned["location"],
                    cleaned["primary_sport"],
                    cleaned["secondary_sport"],
                    cleaned["playing_position"],
                    cleaned["experience_years"],
                    cleaned["playing_level"],
                    cleaned["academy"],
                    cleaned["height"],
                    cleaned["weight"],
                    cleaned["personal_best"],
                    cleaned["skills"],
                    cleaned["achievements"],
                    cleaned["bio"],
                    cleaned["photo_url"],
                    cleaned["video_name"],
                    cleaned["video_size_kb"],
                    cleaned["rating"],
                    cleaned["featured"],
                    athlete_id,
                ),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM athletes WHERE id = ?", (athlete_id,)
            ).fetchone()
            return jsonify(serialize_athlete(updated)), 200
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while updating athlete.", 409, details=str(exc)
            )
        except sqlite3.Error as exc:
            return error_response("Failed to update athlete.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/athletes/<athlete_id>", methods=["DELETE"])
    def delete_athlete(athlete_id):
        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT id, full_name FROM athletes WHERE id = ?", (athlete_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)

            conn.execute("DELETE FROM athletes WHERE id = ?", (athlete_id,))
            conn.commit()
            return jsonify(
                {
                    "message": f"Deleted athlete '{existing['full_name']}' ({athlete_id}) and removed linked shortlists and trial invitations.",
                    "deletedId": athlete_id,
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response("Failed to delete athlete.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    # -----------------------------------------------------------------------
    # Coaches Endpoints
    # -----------------------------------------------------------------------

    @app.route("/api/coaches", methods=["GET"])
    def get_coaches():
        sport = (request.args.get("sport") or "").strip()
        location = (request.args.get("location") or "").strip().lower()
        experience = (request.args.get("experience") or "").strip()
        level = (request.args.get("level") or "").strip()
        search = (request.args.get("search") or "").strip().lower()

        conditions = []
        params = []

        if sport and sport != "All":
            conditions.append("(primary_sport = ? OR secondary_sport = ?)")
            params.extend([sport, sport])

        if location:
            like_loc = f"%{location}%"
            conditions.append(
                "(LOWER(city) LIKE ? OR LOWER(state) LIKE ? OR LOWER(preferred_location) LIKE ?)"
            )
            params.extend([like_loc, like_loc, like_loc])

        if experience and experience != "All":
            if experience == "0-5":
                conditions.append("experience_years <= 5")
            elif experience == "6-10":
                conditions.append("experience_years >= 6 AND experience_years <= 10")
            elif experience == "11+":
                conditions.append("experience_years >= 11")

        if level and level != "All":
            conditions.append("coaching_level = ?")
            params.append(level)

        if search:
            like_term = f"%{search}%"
            conditions.append(
                "("
                "LOWER(full_name) LIKE ? OR "
                "LOWER(primary_sport) LIKE ? OR "
                "LOWER(current_academy) LIKE ? OR "
                "LOWER(certification) LIKE ? OR "
                "LOWER(city) LIKE ? OR "
                "LOWER(state) LIKE ?"
                ")"
            )
            params.extend([like_term] * 6)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        query = f"SELECT * FROM coaches {where_clause} ORDER BY created_at DESC, id ASC"

        conn = None
        try:
            conn = get_connection()
            rows = conn.execute(query, params).fetchall()
            return jsonify([serialize_coach(row) for row in rows]), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve coaches.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/coaches/<coach_id>", methods=["GET"])
    def get_coach_by_id(coach_id):
        conn = None
        try:
            conn = get_connection()
            row = conn.execute(
                "SELECT * FROM coaches WHERE id = ?", (coach_id,)
            ).fetchone()
            if row is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)
            return jsonify(serialize_coach(row)), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve coach.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/coaches", methods=["POST"])
    def create_coach():
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            cleaned, errors, conflict = validate_coach_payload(conn, data)

            custom_id = clean_text(pick_field(data, "id", default=""))
            if custom_id is None:
                errors["id"] = "id must be a string."
            elif custom_id:
                existing = conn.execute(
                    "SELECT 1 FROM coaches WHERE id = ?", (custom_id,)
                ).fetchone()
                if existing is not None:
                    return error_response(
                        f"Coach with ID '{custom_id}' already exists.", 409
                    )

            if errors:
                status = 409 if conflict and len(errors) == 1 and "email" in errors else 400
                return error_response("Coach validation failed.", status, details=errors)

            record_id = custom_id or generate_next_id(conn, "coaches", "COA", 2000)

            conn.execute(
                """
                INSERT INTO coaches (
                    id, full_name, initials, dob, gender, email, mobile,
                    city, state, primary_sport, secondary_sport, experience_years,
                    certification, issuing_org, current_academy, previous_experience,
                    coaching_level, bio, preferred_age_group, preferred_location,
                    achievements, document_name, photo_url
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?
                )
                """,
                (
                    record_id,
                    cleaned["full_name"],
                    cleaned["initials"],
                    cleaned["dob"],
                    cleaned["gender"],
                    cleaned["email"],
                    cleaned["mobile"],
                    cleaned["city"],
                    cleaned["state"],
                    cleaned["primary_sport"],
                    cleaned["secondary_sport"],
                    cleaned["experience_years"],
                    cleaned["certification"],
                    cleaned["issuing_org"],
                    cleaned["current_academy"],
                    cleaned["previous_experience"],
                    cleaned["coaching_level"],
                    cleaned["bio"],
                    cleaned["preferred_age_group"],
                    cleaned["preferred_location"],
                    cleaned["achievements"],
                    cleaned["document_name"],
                    cleaned["photo_url"],
                ),
            )
            conn.commit()
            created = conn.execute(
                "SELECT * FROM coaches WHERE id = ?", (record_id,)
            ).fetchone()
            return jsonify(serialize_coach(created)), 201
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while creating coach.", 409, details=str(exc)
            )
        except sqlite3.Error as exc:
            return error_response("Failed to create coach.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/coaches/<coach_id>", methods=["PUT"])
    def update_coach(coach_id):
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT * FROM coaches WHERE id = ?", (coach_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)

            cleaned, errors, conflict = validate_coach_payload(
                conn, data, exclude_id=coach_id
            )
            if errors:
                status = 409 if conflict and len(errors) == 1 and "email" in errors else 400
                return error_response("Coach validation failed.", status, details=errors)

            conn.execute(
                """
                UPDATE coaches
                SET full_name = ?,
                    initials = ?,
                    dob = ?,
                    gender = ?,
                    email = ?,
                    mobile = ?,
                    city = ?,
                    state = ?,
                    primary_sport = ?,
                    secondary_sport = ?,
                    experience_years = ?,
                    certification = ?,
                    issuing_org = ?,
                    current_academy = ?,
                    previous_experience = ?,
                    coaching_level = ?,
                    bio = ?,
                    preferred_age_group = ?,
                    preferred_location = ?,
                    achievements = ?,
                    document_name = ?,
                    photo_url = ?,
                    updated_at = datetime('now')
                WHERE id = ?
                """,
                (
                    cleaned["full_name"],
                    cleaned["initials"],
                    cleaned["dob"],
                    cleaned["gender"],
                    cleaned["email"],
                    cleaned["mobile"],
                    cleaned["city"],
                    cleaned["state"],
                    cleaned["primary_sport"],
                    cleaned["secondary_sport"],
                    cleaned["experience_years"],
                    cleaned["certification"],
                    cleaned["issuing_org"],
                    cleaned["current_academy"],
                    cleaned["previous_experience"],
                    cleaned["coaching_level"],
                    cleaned["bio"],
                    cleaned["preferred_age_group"],
                    cleaned["preferred_location"],
                    cleaned["achievements"],
                    cleaned["document_name"],
                    cleaned["photo_url"],
                    coach_id,
                ),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM coaches WHERE id = ?", (coach_id,)
            ).fetchone()
            return jsonify(serialize_coach(updated)), 200
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while updating coach.", 409, details=str(exc)
            )
        except sqlite3.Error as exc:
            return error_response("Failed to update coach.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/coaches/<coach_id>", methods=["DELETE"])
    def delete_coach(coach_id):
        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT id, full_name FROM coaches WHERE id = ?", (coach_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)

            conn.execute("DELETE FROM coaches WHERE id = ?", (coach_id,))
            conn.commit()
            return jsonify(
                {
                    "message": f"Deleted coach '{existing['full_name']}' ({coach_id}) and removed linked shortlists and trial invitations.",
                    "deletedId": coach_id,
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response("Failed to delete coach.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    # -----------------------------------------------------------------------
    # Shortlists Endpoints
    # -----------------------------------------------------------------------

    @app.route("/api/shortlists", methods=["GET"])
    def get_shortlists():
        coach_id = (request.args.get("coachId") or "").strip()
        athlete_id = (request.args.get("athleteId") or "").strip()

        conditions = []
        params = []
        if coach_id:
            conditions.append("coach_id = ?")
            params.append(coach_id)
        if athlete_id:
            conditions.append("athlete_id = ?")
            params.append(athlete_id)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        query = f"SELECT * FROM shortlists {where_clause} ORDER BY id DESC"

        conn = None
        try:
            conn = get_connection()
            rows = conn.execute(query, params).fetchall()
            return jsonify([serialize_shortlist(row) for row in rows]), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve shortlists.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/shortlists/<int:shortlist_id>", methods=["GET"])
    def get_shortlist_by_id(shortlist_id):
        conn = None
        try:
            conn = get_connection()
            row = conn.execute(
                "SELECT * FROM shortlists WHERE id = ?", (shortlist_id,)
            ).fetchone()
            if row is None:
                return error_response(f"Shortlist entry '{shortlist_id}' not found.", 404)
            return jsonify(serialize_shortlist(row)), 200
        except sqlite3.Error as exc:
            return error_response("Failed to retrieve shortlist entry.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/shortlists", methods=["POST"])
    def create_shortlist():
        data, err = parse_json_body()
        if err:
            return err

        coach_id = clean_text(pick_field(data, "coachId", "coach_id"))
        athlete_id = clean_text(pick_field(data, "athleteId", "athlete_id"))
        shortlisted_at_raw = pick_field(
            data, "shortlistedAt", "shortlisted_at", date.today().isoformat()
        )

        errors = {}
        if not coach_id:
            errors["coachId"] = "coachId is required."
        if not athlete_id:
            errors["athleteId"] = "athleteId is required."

        shortlisted_date, date_err = parse_date_string(shortlisted_at_raw, "shortlistedAt")
        if date_err:
            errors["shortlistedAt"] = date_err

        if errors:
            return error_response("Shortlist validation failed.", 400, details=errors)

        conn = None
        try:
            conn = get_connection()
            coach = conn.execute(
                "SELECT id FROM coaches WHERE id = ?", (coach_id,)
            ).fetchone()
            if coach is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)

            athlete = conn.execute(
                "SELECT id FROM athletes WHERE id = ?", (athlete_id,)
            ).fetchone()
            if athlete is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)

            existing = conn.execute(
                "SELECT id FROM shortlists WHERE coach_id = ? AND athlete_id = ?",
                (coach_id, athlete_id),
            ).fetchone()
            if existing is not None:
                return error_response(
                    f"Athlete '{athlete_id}' is already shortlisted by coach '{coach_id}'.",
                    409,
                )

            cursor = conn.execute(
                "INSERT INTO shortlists (coach_id, athlete_id, shortlisted_at) VALUES (?, ?, ?)",
                (coach_id, athlete_id, shortlisted_date.isoformat()),
            )
            conn.commit()
            created = conn.execute(
                "SELECT * FROM shortlists WHERE id = ?", (cursor.lastrowid,)
            ).fetchone()
            return jsonify(serialize_shortlist(created)), 201
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while creating shortlist.", 409, details=str(exc)
            )
        except sqlite3.Error as exc:
            return error_response("Failed to create shortlist.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/shortlists/<int:shortlist_id>", methods=["PUT"])
    def update_shortlist(shortlist_id):
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT * FROM shortlists WHERE id = ?", (shortlist_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Shortlist entry '{shortlist_id}' not found.", 404)

            coach_id = clean_text(
                pick_field(data, "coachId", "coach_id", existing["coach_id"])
            )
            athlete_id = clean_text(
                pick_field(data, "athleteId", "athlete_id", existing["athlete_id"])
            )
            shortlisted_at_raw = pick_field(
                data, "shortlistedAt", "shortlisted_at", existing["shortlisted_at"]
            )

            errors = {}
            if not coach_id:
                errors["coachId"] = "coachId is required."
            if not athlete_id:
                errors["athleteId"] = "athleteId is required."

            shortlisted_date, date_err = parse_date_string(shortlisted_at_raw, "shortlistedAt")
            if date_err:
                errors["shortlistedAt"] = date_err

            if errors:
                return error_response("Shortlist validation failed.", 400, details=errors)

            if conn.execute("SELECT 1 FROM coaches WHERE id = ?", (coach_id,)).fetchone() is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)
            if conn.execute("SELECT 1 FROM athletes WHERE id = ?", (athlete_id,)).fetchone() is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)

            duplicate = conn.execute(
                "SELECT id FROM shortlists WHERE coach_id = ? AND athlete_id = ? AND id != ?",
                (coach_id, athlete_id, shortlist_id),
            ).fetchone()
            if duplicate is not None:
                return error_response(
                    f"Athlete '{athlete_id}' is already shortlisted by coach '{coach_id}'.",
                    409,
                )

            conn.execute(
                """
                UPDATE shortlists
                SET coach_id = ?, athlete_id = ?, shortlisted_at = ?
                WHERE id = ?
                """,
                (coach_id, athlete_id, shortlisted_date.isoformat(), shortlist_id),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM shortlists WHERE id = ?", (shortlist_id,)
            ).fetchone()
            return jsonify(serialize_shortlist(updated)), 200
        except sqlite3.Error as exc:
            return error_response("Failed to update shortlist entry.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/shortlists/<int:shortlist_id>", methods=["DELETE"])
    def delete_shortlist_by_id(shortlist_id):
        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT * FROM shortlists WHERE id = ?", (shortlist_id,)
            ).fetchone()
            if existing is None:
                return error_response(f"Shortlist entry '{shortlist_id}' not found.", 404)

            conn.execute("DELETE FROM shortlists WHERE id = ?", (shortlist_id,))
            conn.commit()
            return jsonify(
                {
                    "message": f"Removed shortlist entry '{shortlist_id}'.",
                    "deletedId": shortlist_id,
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response("Failed to delete shortlist entry.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/shortlists", methods=["DELETE"])
    def delete_shortlist_by_pair():
        coach_id = (request.args.get("coachId") or "").strip()
        athlete_id = (request.args.get("athleteId") or "").strip()
        if not coach_id or not athlete_id:
            return error_response(
                "Both coachId and athleteId query parameters are required to remove a shortlist pair.",
                400,
            )

        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT id FROM shortlists WHERE coach_id = ? AND athlete_id = ?",
                (coach_id, athlete_id),
            ).fetchone()
            if existing is None:
                return error_response(
                    f"Shortlist entry for coach '{coach_id}' and athlete '{athlete_id}' not found.",
                    404,
                )

            conn.execute("DELETE FROM shortlists WHERE id = ?", (existing["id"],))
            conn.commit()
            return jsonify(
                {
                    "message": f"Removed athlete '{athlete_id}' from coach '{coach_id}' shortlist.",
                    "deletedId": existing["id"],
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response("Failed to remove shortlist entry.", 500, details=str(exc))
        finally:
            if conn is not None:
                conn.close()

    # -----------------------------------------------------------------------
    # Trial Invitations Endpoints
    # -----------------------------------------------------------------------

    @app.route("/api/trial-invitations", methods=["GET"])
    def get_trial_invitations():
        athlete_id = (request.args.get("athleteId") or "").strip()
        coach_id = (request.args.get("coachId") or "").strip()
        status_filter = (request.args.get("status") or "").strip()

        conditions = []
        params = []

        if athlete_id and athlete_id != "All":
            conditions.append("athlete_id = ?")
            params.append(athlete_id)
        if coach_id and coach_id != "All":
            conditions.append("coach_id = ?")
            params.append(coach_id)
        if status_filter and status_filter != "All":
            conditions.append("status = ?")
            params.append(status_filter)

        where_clause = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        query = f"SELECT * FROM trial_invitations {where_clause} ORDER BY created_at DESC, id DESC"

        conn = None
        try:
            conn = get_connection()
            rows = conn.execute(query, params).fetchall()
            return jsonify([serialize_invitation(row) for row in rows]), 200
        except sqlite3.Error as exc:
            return error_response(
                "Failed to retrieve trial invitations.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/trial-invitations/<invitation_id>", methods=["GET"])
    def get_trial_invitation_by_id(invitation_id):
        conn = None
        try:
            conn = get_connection()
            row = conn.execute(
                "SELECT * FROM trial_invitations WHERE id = ?", (invitation_id,)
            ).fetchone()
            if row is None:
                return error_response(
                    f"Trial invitation '{invitation_id}' not found.", 404
                )
            return jsonify(serialize_invitation(row)), 200
        except sqlite3.Error as exc:
            return error_response(
                "Failed to retrieve trial invitation.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/trial-invitations", methods=["POST"])
    def create_trial_invitation():
        data, err = parse_json_body()
        if err:
            return err

        athlete_id = clean_text(pick_field(data, "athleteId", "athlete_id"))
        coach_id = clean_text(pick_field(data, "coachId", "coach_id"))
        sport = clean_text(pick_field(data, "sport"))
        trial_date_raw = pick_field(data, "trialDate", "trial_date")
        trial_location = clean_text(pick_field(data, "trialLocation", "trial_location"))
        message = clean_text(pick_field(data, "message"))
        status = clean_text(pick_field(data, "status", default="Pending")) or "Pending"
        created_at_raw = pick_field(
            data, "createdAt", "created_at", date.today().isoformat()
        )

        errors = {}
        if not athlete_id:
            errors["athleteId"] = "athleteId is required."
        if not coach_id:
            errors["coachId"] = "coachId is required."
        if sport not in VALID_SPORTS:
            errors["sport"] = f"Sport must be one of: {', '.join(VALID_SPORTS)}."

        trial_date, trial_date_err = parse_date_string(trial_date_raw, "trialDate")
        if trial_date_err:
            errors["trialDate"] = trial_date_err

        if not trial_location:
            errors["trialLocation"] = "Trial location is required."
        if message is None or len(message) < 5:
            errors["message"] = "Message is required and must be at least 5 characters."
        if status not in VALID_INVITATION_STATUSES:
            errors["status"] = f"Status must be one of: {', '.join(VALID_INVITATION_STATUSES)}."

        created_date, created_date_err = parse_date_string(created_at_raw, "createdAt")
        if created_date_err:
            errors["createdAt"] = created_date_err

        conn = None
        try:
            conn = get_connection()

            custom_id = clean_text(pick_field(data, "id", default=""))
            if custom_id is None:
                errors["id"] = "id must be a string."
            elif custom_id:
                if conn.execute(
                    "SELECT 1 FROM trial_invitations WHERE id = ?", (custom_id,)
                ).fetchone() is not None:
                    return error_response(
                        f"Trial invitation with ID '{custom_id}' already exists.", 409
                    )

            if errors:
                return error_response(
                    "Trial invitation validation failed.", 400, details=errors
                )

            if conn.execute("SELECT 1 FROM athletes WHERE id = ?", (athlete_id,)).fetchone() is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)
            if conn.execute("SELECT 1 FROM coaches WHERE id = ?", (coach_id,)).fetchone() is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)

            record_id = custom_id or generate_next_id(
                conn, "trial_invitations", "INV", 3000
            )

            conn.execute(
                """
                INSERT INTO trial_invitations (
                    id, athlete_id, coach_id, sport, trial_date,
                    trial_location, message, status, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    record_id,
                    athlete_id,
                    coach_id,
                    sport,
                    trial_date.isoformat(),
                    trial_location,
                    message,
                    status,
                    created_date.isoformat(),
                ),
            )
            conn.commit()
            created = conn.execute(
                "SELECT * FROM trial_invitations WHERE id = ?", (record_id,)
            ).fetchone()
            return jsonify(serialize_invitation(created)), 201
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while creating trial invitation.",
                409,
                details=str(exc),
            )
        except sqlite3.Error as exc:
            return error_response(
                "Failed to create trial invitation.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/trial-invitations/<invitation_id>", methods=["PUT"])
    def update_trial_invitation(invitation_id):
        data, err = parse_json_body()
        if err:
            return err

        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT * FROM trial_invitations WHERE id = ?", (invitation_id,)
            ).fetchone()
            if existing is None:
                return error_response(
                    f"Trial invitation '{invitation_id}' not found.", 404
                )

            athlete_id = clean_text(
                pick_field(data, "athleteId", "athlete_id", existing["athlete_id"])
            )
            coach_id = clean_text(
                pick_field(data, "coachId", "coach_id", existing["coach_id"])
            )
            sport = clean_text(pick_field(data, "sport", default=existing["sport"]))
            trial_date_raw = pick_field(
                data, "trialDate", "trial_date", existing["trial_date"]
            )
            trial_location = clean_text(
                pick_field(
                    data, "trialLocation", "trial_location", existing["trial_location"]
                )
            )
            message = clean_text(pick_field(data, "message", default=existing["message"]))
            status = clean_text(pick_field(data, "status", default=existing["status"]))

            errors = {}
            if not athlete_id:
                errors["athleteId"] = "athleteId is required."
            if not coach_id:
                errors["coachId"] = "coachId is required."
            if sport not in VALID_SPORTS:
                errors["sport"] = f"Sport must be one of: {', '.join(VALID_SPORTS)}."

            trial_date, trial_date_err = parse_date_string(trial_date_raw, "trialDate")
            if trial_date_err:
                errors["trialDate"] = trial_date_err

            if not trial_location:
                errors["trialLocation"] = "Trial location is required."
            if message is None or len(message) < 5:
                errors["message"] = "Message is required and must be at least 5 characters."
            if status not in VALID_INVITATION_STATUSES:
                errors["status"] = f"Status must be one of: {', '.join(VALID_INVITATION_STATUSES)}."

            if errors:
                return error_response(
                    "Trial invitation validation failed.", 400, details=errors
                )

            if conn.execute("SELECT 1 FROM athletes WHERE id = ?", (athlete_id,)).fetchone() is None:
                return error_response(f"Athlete '{athlete_id}' not found.", 404)
            if conn.execute("SELECT 1 FROM coaches WHERE id = ?", (coach_id,)).fetchone() is None:
                return error_response(f"Coach '{coach_id}' not found.", 404)

            conn.execute(
                """
                UPDATE trial_invitations
                SET athlete_id = ?,
                    coach_id = ?,
                    sport = ?,
                    trial_date = ?,
                    trial_location = ?,
                    message = ?,
                    status = ?,
                    updated_at = datetime('now')
                WHERE id = ?
                """,
                (
                    athlete_id,
                    coach_id,
                    sport,
                    trial_date.isoformat(),
                    trial_location,
                    message,
                    status,
                    invitation_id,
                ),
            )
            conn.commit()
            updated = conn.execute(
                "SELECT * FROM trial_invitations WHERE id = ?", (invitation_id,)
            ).fetchone()
            return jsonify(serialize_invitation(updated)), 200
        except sqlite3.IntegrityError as exc:
            return error_response(
                "Database constraint error while updating trial invitation.",
                409,
                details=str(exc),
            )
        except sqlite3.Error as exc:
            return error_response(
                "Failed to update trial invitation.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()

    @app.route("/api/trial-invitations/<invitation_id>", methods=["DELETE"])
    def delete_trial_invitation(invitation_id):
        conn = None
        try:
            conn = get_connection()
            existing = conn.execute(
                "SELECT id FROM trial_invitations WHERE id = ?", (invitation_id,)
            ).fetchone()
            if existing is None:
                return error_response(
                    f"Trial invitation '{invitation_id}' not found.", 404
                )

            conn.execute("DELETE FROM trial_invitations WHERE id = ?", (invitation_id,))
            conn.commit()
            return jsonify(
                {
                    "message": f"Deleted trial invitation '{invitation_id}'.",
                    "deletedId": invitation_id,
                }
            ), 200
        except sqlite3.Error as exc:
            return error_response(
                "Failed to delete trial invitation.", 500, details=str(exc)
            )
        finally:
            if conn is not None:
                conn.close()
                FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

    @app.route("/")
    def serve_index():
        return send_from_directory(FRONTEND_DIR, "index.html")


    @app.route("/<path:filename>")
    def serve_static_files(filename):
        if filename.startswith("api/"):
            return error_response("Requested resource or endpoint not found.", 404)
        return send_from_directory(FRONTEND_DIR, filename)

    # -----------------------------------------------------------------------
    # Global JSON Error Handlers
    # -----------------------------------------------------------------------

    @app.errorhandler(400)
    def handle_bad_request(err):
        return error_response("Bad request.", 400, details=str(err))

    @app.errorhandler(404)
    def handle_not_found(err):
        return error_response("Requested resource or endpoint not found.", 404)

    @app.errorhandler(405)
    def handle_method_not_allowed(err):
        return error_response("HTTP method not allowed for this endpoint.", 405)

    @app.errorhandler(500)
    def handle_internal_error(err):
        return error_response("Internal server error.", 500)

    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="127.0.0.1", port=port, debug=True)
