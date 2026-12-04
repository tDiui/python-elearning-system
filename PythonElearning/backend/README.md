# Backend configuration

## Database

Set DATABASE_URL in ackend/.env before running Prisma or starting the backend. Example:

`env
DATABASE_URL="sqlserver://HOST:1433;database=DB_NAME;user=DB_USER;password=DB_PASSWORD;encrypt=true;trustServerCertificate=true"
`

After configuring the database, run:

`powershell
npx prisma validate --schema prisma/schema.prisma
npx prisma generate --schema prisma/schema.prisma
`


## Encrypted admin AI settings

The admin Settings page stores its AI provider, model, API key, and prompt in
`data/system-settings.enc`. The settings file is encrypted with
AES-256-GCM and is excluded from Git.

Before saving settings, add a `SYSTEM_SETTINGS_ENCRYPTION_KEY` value containing
64 hexadecimal characters to the backend `.env` file. Generate a key locally
with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Keep this key private and stable. If it is lost or changed, the backend cannot
decrypt the existing settings file.

## AI learning path configuration

The backend calls Gemini or OpenAI-compatible providers when generating a
personalized learning path.

- `AI_PROVIDER`: default provider when no admin setting is saved (`gemini` or `openai`).
- `GEMINI_API_KEY`, `GEMINI_MODEL`: used for Gemini.
- `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`: used for OpenAI-compatible providers.
- Admin Settings (`provider/model/apiKey/prompt`) take priority when saved; environment variables are fallback.

The prompt saved in Admin Settings is used as the instruction part of the
learning-path prompt, while backend still appends required learning context and
JSON output rules.

## Admin backup/restore

Set BACKUP_DIR in ackend/.env to a directory containing SQL Server backup files.
The admin backup API only lists/accepts files inside that directory and whitelists
.bak/.sql names. Current implementation provides Admin-only routes and UI scaffold;
it does **not** automatically execute SQL Server BACKUP DATABASE / RESTORE DATABASE ... WITH REPLACE.
Run restore only on a test database and verify backups before use.

## Lesson publishing status

Lessons use `Status` (`Draft` or `Published`) and the existing
`DurationMinutes` field. Existing lessons are initialized as `Published`;
newly created lessons start as `Draft`. To add the status column to another
SQL Server database, run this idempotent script from the backend directory:

```powershell
.\node_modules\.bin\prisma.cmd db execute --file prisma\manual-updates\add_lesson_status.sql --schema prisma\schema.prisma
.\node_modules\.bin\prisma.cmd generate --schema prisma\schema.prisma
```

## Course question bank

The teacher question bank requires the `QuestionBankQuestions` table. Apply its
idempotent SQL Server script from the backend directory before using the
question-bank API:

```powershell
.\node_modules\.bin\prisma.cmd db execute --file prisma\manual-updates\add_question_bank.sql --schema prisma\schema.prisma
.\node_modules\.bin\prisma.cmd generate --schema prisma\schema.prisma
```
