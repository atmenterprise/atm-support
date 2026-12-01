CREATE TABLE IF NOT EXISTS support_issues (
    reference uuid PRIMARY KEY,
    product text NOT NULL CHECK (product IN ('koonj', 'content-studio', 'openmarkdown')),
    summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 160),
    description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 10000),
    email text NOT NULL CHECK (char_length(email) BETWEEN 1 AND 254),
    created_at timestamptz NOT NULL DEFAULT now()
);
