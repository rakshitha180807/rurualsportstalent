-- SQLite Schema for Sports Talent Discovery Platform
-- Represents the core entities managed by the application:
-- athletes, coaches, shortlists, and trial_invitations.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS athletes (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    initials TEXT NOT NULL,
    dob TEXT NOT NULL,
    age INTEGER NOT NULL CHECK (age >= 5 AND age <= 60),
    gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    mobile TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    location TEXT NOT NULL,
    primary_sport TEXT NOT NULL CHECK (
        primary_sport IN (
            'Cricket', 'Football', 'Basketball', 'Volleyball',
            'Badminton', 'Athletics', 'Hockey', 'Kabaddi', 'Other Sports'
        )
    ),
    secondary_sport TEXT NOT NULL DEFAULT '' CHECK (
        secondary_sport = '' OR secondary_sport IN (
            'Cricket', 'Football', 'Basketball', 'Volleyball',
            'Badminton', 'Athletics', 'Hockey', 'Kabaddi', 'Other Sports'
        )
    ),
    playing_position TEXT NOT NULL,
    experience_years REAL NOT NULL CHECK (experience_years >= 0 AND experience_years <= 40),
    playing_level TEXT NOT NULL CHECK (
        playing_level IN ('Beginner', 'Intermediate', 'Advanced', 'Professional')
    ),
    academy TEXT NOT NULL DEFAULT 'Independent Athlete',
    height TEXT NOT NULL,
    weight TEXT NOT NULL,
    personal_best TEXT NOT NULL,
    skills TEXT NOT NULL DEFAULT '[]',
    achievements TEXT NOT NULL,
    bio TEXT NOT NULL,
    photo_url TEXT NOT NULL DEFAULT '',
    video_name TEXT NOT NULL DEFAULT '',
    video_size_kb INTEGER NOT NULL DEFAULT 0 CHECK (video_size_kb >= 0),
    rating TEXT NOT NULL DEFAULT 'New Talent',
    featured INTEGER NOT NULL DEFAULT 1 CHECK (featured IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coaches (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    initials TEXT NOT NULL,
    dob TEXT NOT NULL,
    gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    mobile TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    primary_sport TEXT NOT NULL CHECK (
        primary_sport IN (
            'Cricket', 'Football', 'Basketball', 'Volleyball',
            'Badminton', 'Athletics', 'Hockey', 'Kabaddi', 'Other Sports'
        )
    ),
    secondary_sport TEXT NOT NULL DEFAULT '' CHECK (
        secondary_sport = '' OR secondary_sport IN (
            'Cricket', 'Football', 'Basketball', 'Volleyball',
            'Badminton', 'Athletics', 'Hockey', 'Kabaddi', 'Other Sports'
        )
    ),
    experience_years REAL NOT NULL CHECK (experience_years >= 0 AND experience_years <= 60),
    certification TEXT NOT NULL,
    issuing_org TEXT NOT NULL,
    current_academy TEXT NOT NULL,
    previous_experience TEXT NOT NULL,
    coaching_level TEXT NOT NULL CHECK (
        coaching_level IN ('Beginner', 'Intermediate', 'Advanced', 'Professional')
    ),
    bio TEXT NOT NULL,
    preferred_age_group TEXT NOT NULL CHECK (
        preferred_age_group IN (
            'Under 14', 'Under 17', 'Under 19', '20+ Senior', 'All Age Groups'
        )
    ),
    preferred_location TEXT NOT NULL,
    achievements TEXT NOT NULL,
    document_name TEXT NOT NULL DEFAULT 'Not attached',
    photo_url TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shortlists (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    coach_id TEXT NOT NULL,
    athlete_id TEXT NOT NULL,
    shortlisted_at TEXT NOT NULL DEFAULT (date('now')),
    UNIQUE (coach_id, athlete_id),
    FOREIGN KEY (coach_id) REFERENCES coaches (id) ON DELETE CASCADE,
    FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS trial_invitations (
    id TEXT PRIMARY KEY,
    athlete_id TEXT NOT NULL,
    coach_id TEXT NOT NULL,
    sport TEXT NOT NULL CHECK (
        sport IN (
            'Cricket', 'Football', 'Basketball', 'Volleyball',
            'Badminton', 'Athletics', 'Hockey', 'Kabaddi', 'Other Sports'
        )
    ),
    trial_date TEXT NOT NULL,
    trial_location TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (
        status IN ('Pending', 'Accepted', 'Rejected')
    ),
    created_at TEXT NOT NULL DEFAULT (date('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (athlete_id) REFERENCES athletes (id) ON DELETE CASCADE,
    FOREIGN KEY (coach_id) REFERENCES coaches (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_athletes_primary_sport ON athletes (primary_sport);
CREATE INDEX IF NOT EXISTS idx_athletes_state ON athletes (state);
CREATE INDEX IF NOT EXISTS idx_coaches_primary_sport ON coaches (primary_sport);
CREATE INDEX IF NOT EXISTS idx_shortlists_coach_id ON shortlists (coach_id);
CREATE INDEX IF NOT EXISTS idx_shortlists_athlete_id ON shortlists (athlete_id);
CREATE INDEX IF NOT EXISTS idx_invitations_athlete_id ON trial_invitations (athlete_id);
CREATE INDEX IF NOT EXISTS idx_invitations_coach_id ON trial_invitations (coach_id);
CREATE INDEX IF NOT EXISTS idx_invitations_status ON trial_invitations (status);
