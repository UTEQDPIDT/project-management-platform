# UTEQ Project Management Platform - API

Backend REST API for the UTEQ Project Management Platform built with NestJS.

## Tech Stack

- **Framework:** [NestJS](https://nestjs.com/)
- **Database:** [MongoDB](https://www.mongodb.com/) + [Mongoose](https://mongoosejs.com/)
- **Authentication:** [Passport.js](http://www.passportjs.org/) (Google OAuth 2.0 + JWT)
- **Authorization:** [CASL](https://casl.js.org/) (Attribute-based access control)
- **Validation:** [class-validator](https://github.com/typestack/class-validator) + [class-transformer](https://github.com/typestack/class-transformer)
- **API Docs:** [Swagger](https://swagger.io/) (OpenAPI)
- **Security:** [Helmet](https://helmetjs.github.io/) + Rate Limiting

---

## Prerequisites

Ensure MongoDB is running. The easiest way is via Docker:

```bash
docker compose -f docker-compose.dev.yml up mongodb
```

---

## Environment Setup

1. Copy the sample environment file:

```bash
cp sample.env .env.development
```

2. Fill in the required variables:

| Variable                 | Description                       | Required |
| ------------------------ | --------------------------------- | -------- |
| `PORT`                   | API server port                   | Yes      |
| `FRONTEND_URL`           | Frontend URL for CORS             | Yes      |
| `MONGO_HOST`             | MongoDB connection host           | Yes      |
| `MONGO_DB_NAME`          | Database name                     | Yes      |
| `GOOGLE_CLIENT_ID`       | Google OAuth client ID            | Yes      |
| `GOOGLE_CLIENT_SECRET`   | Google OAuth client secret        | Yes      |
| `GOOGLE_CALLBACK_URL`    | OAuth callback URL                | Yes      |
| `JWT_SECRET`             | Access token secret               | Yes      |
| `JWT_EXPIRES_IN`         | Access token expiry (e.g., `8h`)  | Yes      |
| `COOKIE_SECURE`          | Set `true` only when HTTPS is enabled end-to-end | Yes      |
| `REFRESH_JWT_SECRET`     | Refresh token secret              | Yes      |
| `REFRESH_JWT_EXPIRES_IN` | Refresh token expiry (e.g., `7d`) | Yes      |
| `SEED_PASSWORD`          | Password for seeded users         | Yes      |
| `RECAPTCHA_ENABLED`      | Set `false` only for local/manual testing | Yes      |
| `RECAPTCHA_SECRET_KEY`   | Google reCAPTCHA secret used when reCAPTCHA is enabled | Yes      |
| `FORGOT_PASSWORD_COOLDOWN_SECONDS` | Cooldown per account between forgot-password emails | Yes |
| `FORGOT_PASSWORD_EMAIL_RATE_LIMIT_MAX_ATTEMPTS` | Max forgot-password attempts per email in the rate-limit window | Yes |
| `FORGOT_PASSWORD_EMAIL_RATE_LIMIT_WINDOW_SECONDS` | Window size for per-email forgot-password rate limiting | Yes |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | Lifetime of reset-password token | Yes |

### Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable the Google+ API
4. Go to Credentials → Create OAuth 2.0 Client ID
5. Add authorized redirect URI: `http://localhost:3001/api/auth/google/callback`
6. Copy Client ID and Client Secret to your `.env.development`

---

## Getting Started

### With Docker (Recommended)

```bash
docker compose -f docker-compose.dev.yml up --build
```

The API will be available at [http://localhost:3001/api](http://localhost:3001/api)

---

## API Documentation

Swagger documentation is available at:

```
http://localhost:3001/api/docs
```

### Event scope migration

Before deploying the event scope/type change, back up MongoDB and stop all API
instances and other event writers. With `MONGO_HOST` and `MONGO_DB_NAME` set
explicitly (and `NODE_ENV=production`, `MONGO_USER`, and `MONGO_PASSWORD` for
authenticated production databases), run `pnpm --filter api migrate:event-scope`
from the repository root in an environment that can reach MongoDB. The script
uses the `rs0` replica set and renames the existing event `type` field to
`eventScope`; it is safe to rerun. It stops without changes if any event has
missing, invalid, or conflicting scope fields. Resolve those records and rerun
before starting the updated API and web app together.

Existing events remain without an `eventType` until edited. Creating an event
requires both `eventScope` and `eventType`; the form also requires a type when
editing an unclassified event.

### Certifications

Administrators can generate an `asesoria_certificaciones` recognition for a
teacher without a project. Specify `periodicity` (`term` or `annual`),
`periodYear`, and `period` (`C1`, `C2`, or `C3`) for a term. Optional
`includeStudents` and `includeRequested` default to false. The issue date
determines the period; completed certifications are included by default.
Students are deduplicated by case-insensitive email, while completed/requested
totals count certification records. Records must have an email, and must also
have a name when the student list is requested. The PDF preview is generated
when the recognition is created or refreshed; the DOCX is generated from
current data on download, so refresh the recognition to update the preview.

Authenticated users can register their own certification with `POST /certifications`
(multipart fields `academy`, `issuer`, `software`, `level`, `issueDate` in
`YYYY-MM-DD` format, and `file`). PDFs are limited to 5 MiB. `GET /certifications`
returns only the caller's records, or all records for administrators.
`GET /certifications/:id/file` downloads the PDF for its owner or an administrator.
The issue date cannot be later than today in the `America/Mexico_City` time zone.
The `GET /catalogs/certification/{academies,issuers,software}` endpoints list
available choices. Administrators can add, rename, and delete entries using
`POST`, `PATCH`, and `DELETE` on those endpoints. Existing certifications retain
their original names when a catalog entry is changed or deleted. Initial choices
are seeded once and are not restored when an administrator deletes them.

### Project participants and metrics

The project owner or an administrator can use `PATCH /projects/:id/members`
with `{ "membershipId": "...", "selected": true }` to select or exclude an
active team membership. Existing and newly added memberships are selected by
default. Excluded members cannot access the project or its activities, products,
and project-backed files through the project resource endpoints; the project
owner and administrators retain access. Products separately registered with an
event remain subject to that event's visibility rules.
Without a linked team, the creator or an administrator can use
`PATCH /projects/:id/individual-participants` with `{ "userId": "...",
"selected": true }` to add or remove a registered user. The creator remains a
participant, and individually added participants have project collaboration
access. Remove individual participants before linking or changing a team.
The selection cannot be changed after final validation or closure. Changing the
project's team clears the old team's exclusions.
When changing selections, at least one active team membership must remain
selected. Projects with no active team members, or older projects with no
selected members, can be repaired by selecting a member once one is available.
If the project owner is an active team member, their membership is always
selected and cannot be unchecked, including on older projects where it was
previously excluded. This also applies to the dashboard's participant counts.

The project dashboard counts selected active members by user type once per
qualifying project. For a project without a team, it counts the owner and
individually added participants.
Projects must be visible, first- or finally validated, and have a start date in
the selected period. These are current membership counts, not historical
snapshots. Legacy memberships with a missing status or a case-insensitive
`ACTIVE` status are treated as active, matching project access rules.

### Team leadership

The team creator is the default leader, including for existing teams without a
stored assignment. The creator, current leader or an administrator can use
`PATCH /teams/:id/leader` with `{ "userId": "..." }` to designate an active
team owner or member. The creator and current leader both have team management
permissions, including reassignment and deletion; former leaders lose those
permissions. Select another leader before removing the current
leader or changing their role to collaborator.

### Project leadership

The creator and current project leader can manage the project. Existing projects
without a stored leader use their creator as leader. `PATCH /projects/:id/leader`
accepts `{ "userId": "..." }` for a selected active participant, or
`{ "userId": null }` to explicitly clear the leader. A new team-linked project
starts without a leader if its creator is not an active team participant.
Reassign or clear the leader before deselecting or removing that participant.
Clear the leader and remove individual participants before changing or unlinking
the team. A team with linked projects cannot be deleted until they are unlinked.
Leadership assignment and team membership changes require MongoDB transactions.

### Constancias de investigación

Administrators issue and refresh constancias from **Constancias**. Only teachers
who own a project or are active, selected team or individual participants are eligible, and
projects under review are excluded. The administrator enters a folio, which is
unique per issuance year. Refreshing replaces the stored PDF using the current
project and activity data while retaining the same teacher, project, folio, and
issuance date. The teacher and project must still be eligible. PDFs are stored
in the `recognitions` GridFS bucket.
The documents dashboard shows the recorded project name and whether the project
currently has a linked team. If the project was deleted, team status is unavailable.
The project table lists active team members selected for that project, rather
than every member of the team. The project owner's active membership remains
selected even if an older exclusion record exists.
The optional **Usar roles del equipo** setting is saved with each document and
used on refresh and DOCX download. When enabled, research groups use their
designated leader or member role, student teams use **Asesor de Proyecto**, and
teams without a grade use **Líder de equipo** or **Miembro de equipo**.
When disabled, project leaders use **Líder de Proyecto** and other
participants use **Miembro Desarrollador de Proyecto**. If the
teacher is not an active selected team member or the project has no team, the
project role is used. Legacy documents default to project roles when regenerated.
Recommended hours default to 6 for project or selected team leaders and 3 for
members and advisers, unless manually specified.
Changing a leader does not alter an already stored PDF until it is refreshed;
the editable DOCX is generated from current data when downloaded.

Place the official single-page PDF letterhead at `apps/web/app/letterhead.pdf`
before building either API Docker image. It is embedded on each page. To use
another deployed file, set `LETTERHEAD_PATH` to an absolute path accessible to
the API process. A missing or invalid letterhead prevents issuance; it does not
produce an unletterheaded document.

Recognition PDFs embed Arimo, an open-source Arial-compatible font, in regular
and bold weights. The font files are installed with the API's dependencies.

Project completion is the rounded percentage of completed project activities,
or zero when there are none. For existing databases, run the following once
with the MongoDB environment variables configured and activity writes paused:

```bash
pnpm --filter api migrate:project-progress
```

Back up the database before running the backfill. Normal activity creation,
status updates, and deletion subsequently recalculate the stored percentage.

### User types

New accounts default to Maestro when the email begins with an ASCII letter and
Estudiante when it begins with a digit. Users can change their type in their
profile. An email beginning with another character requires an explicitly
selected type.

To reclassify existing accounts, back up MongoDB and pause user profile writes.
Configure the MongoDB environment variables for the target database. The first
command previews counts without changing data; the second applies the migration:

```bash
pnpm --filter api migrate:user-types
pnpm --filter api migrate:user-types --apply
```

The migration preserves Administrativo users, skips and counts unclassifiable
emails, and leaves other profile fields untouched. It is safe to rerun, but
reclassifies matching users again even if they manually changed their type.

---

## Security Notes

### HTTP and Cookie Behavior

This API may run in environments where TLS termination is not yet available at the application boundary. In those cases, authentication cookies remain configured with `secure: false` by design so browsers will continue sending them over HTTP during login and refresh flows.

This should not be interpreted as the target end state for an internet-exposed deployment. Setting `secure: true` is still the recommended posture once HTTPS is available, but enabling it before TLS exists would break authentication.

Current runtime behavior:

- `COOKIE_SECURE=false` keeps login/refresh flows working over HTTP environments.
- `COOKIE_SECURE=true` must be used in HTTPS environments so auth cookies are never sent over plaintext transport.

### reCAPTCHA Behavior

- `RECAPTCHA_ENABLED=false` is intended only for local development or manual Postman testing.
- `RECAPTCHA_ENABLED=true` requires a valid `RECAPTCHA_SECRET_KEY` and valid `recaptchaToken` values from the client.
- When reCAPTCHA is disabled locally, `mock-login`, `mock-register`, and `forgot-password` can be tested without sending `recaptchaToken`.

### Forgot-Password Abuse Controls

- Forgot-password requests are rate-limited per email based on `FORGOT_PASSWORD_EMAIL_RATE_LIMIT_MAX_ATTEMPTS` and `FORGOT_PASSWORD_EMAIL_RATE_LIMIT_WINDOW_SECONDS`.
- Forgot-password requests apply a per-account cooldown using `FORGOT_PASSWORD_COOLDOWN_SECONDS`.
- Responses remain generic to avoid account enumeration, even when limits are reached.
- Reset tokens expire according to `PASSWORD_RESET_TOKEN_TTL_MINUTES` and are invalidated after successful use.

### Compensating Controls

The current implementation relies on the following controls while HTTP remains an infrastructure constraint:

- `httpOnly` authentication cookies to reduce script-level token access.
- `sameSite: 'lax'` cookies to limit some cross-site request scenarios.
- CORS restricted to `FRONTEND_URL` in the Nest bootstrap.
- Helmet enabled for HTTP header hardening.
- Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted`, and `transform` enabled.
- Explicit authorization checks for privileged user-management operations.
- Sensitive user fields excluded from standard query results by default.
- Rate limiting on file upload routes.

### Deployment Recommendation

Before exposing this API outside a trusted internal network, place it behind a reverse proxy or gateway that terminates TLS. Once HTTPS is enforced, update cookie configuration to use `secure: true`.

---

## Project Structure

```
apps/api/src/
├── main.ts                 # Application entry point
├── app.module.ts           # Root module
│
├── auth/                   # Authentication module
│   ├── strategies/         # Passport strategies (Google, JWT)
│   ├── guards/             # Auth guards
│   └── config/             # Auth configuration
│
├── casl/                   # Authorization (CASL abilities)
│
├── users/                  # Users module
├── teams/                  # Teams module
├── projects/               # Projects module
├── products/               # Products module
├── events/                 # Events module
├── activities/             # Activities module
├── files/                  # File uploads module
├── catalogs/               # Catalog data (divisions, programs, etc.)
│
├── schemas/                # Mongoose schemas
├── seed/                   # Database seeding
└── common/                 # Shared utilities, decorators, pipes
```

---

## Available Scripts

| Command            | Description                 |
| ------------------ | --------------------------- |
| `pnpm dev`         | Start in watch mode         |
| `pnpm build`       | Build for production        |
| `pnpm start:prod`  | Start production server     |
| `pnpm lint`        | Run ESLint with auto-fix    |
| `pnpm test`        | Run unit tests              |
| `pnpm test:watch`  | Run tests in watch mode     |
| `pnpm test:cov`    | Run tests with coverage     |
| `pnpm test:e2e`    | Run end-to-end tests        |
| `pnpm check-types` | Type check without emitting |

---

## Database Seeding

The API includes seed data for catalogs and initial users. Seeding runs automatically on startup if the database is empty.

Seeded users use the password defined in `SEED_PASSWORD`.

---

## Learn More

- [NestJS Documentation](https://docs.nestjs.com)
- [Mongoose Documentation](https://mongoosejs.com/docs/)
- [CASL Documentation](https://casl.js.org/v6/en/guide/intro)
- [Passport.js Documentation](http://www.passportjs.org/docs/)
