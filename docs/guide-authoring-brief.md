# User and Administrator Guide Authoring Brief

## Purpose and instructions for the guide writer

Use this brief together with the linked READMEs and a focused read-only review of the web application and API. Draft two separate, task-based guides for the people who use the platform:

1. **User Guide** - for teachers, students, and other regular users.
2. **Administrator Guide** - for users with administrative permissions, including certification validators where applicable.

Explain the actual screens and actions in plain language. Use the interface labels users will see, numbered steps, prerequisites, expected results, and common error/recovery guidance. Explain which role can do each task. Do not copy developer setup instructions into end-user procedures, assume every user sees every action, or invent missing fields or behaviors. Where this brief and the current application disagree, verify the current behavior and flag unresolved discrepancies for the platform owner.

## What the platform manages

The platform supports institutional projects and their activities, products, events, and evidence files. It also supports teams and project participants, individual products, user certifications, administrative certification workflows, recognition documents (including `Constancias`), catalogs, and dashboards.

Some records are related: projects can be connected to teams; activities and products can be associated with projects or events; files can be attached to activities and products. Describe how to create and find each record, how relationships affect access, and how to navigate from one record to related records. Verify exact form fields, button names, and status options in the application before writing procedures.

## User Guide: topics to cover

- **Access and profile:** Explain the available sign-in, registration, password recovery, and profile-editing flows as they exist in the UI. Users can change their user type in their profile. New-account defaults are based on the first email character: an ASCII letter defaults to `Maestro`, a digit to `Estudiante`; other starting characters require an explicit type. Verify which account flows are enabled for the intended environment.
- **Projects:** Explain project creation, editing, finding, progress/status, and team association. A project can be team-linked or have no team. For a project without a team, its creator can add registered individual participants. The creator remains a participant.
- **Teams:** Explain team creation, membership, invitations or requests if present in the UI, member roles/status, and how users find their teams. The creator is the default team leader. Only active team owners or members can be designated leader.
- **Project participants and access:** Team memberships are selected for a project by default, including new memberships. The project owner or an administrator can select or exclude active team memberships. Excluded members cannot access that project and its project activities, products, or project-backed files through project resources. Event-registered products follow event visibility rules instead. For projects without a team, the creator or an administrator can add registered individual participants. Explain that participant selection cannot be changed after final validation or closure; at least one active team member must remain selected; an active team-member project owner cannot be deselected. Individual participants must be removed before linking or changing a team.
- **Events and products:** Explain how to create and manage events, and how event-related products differ from independent products. Event creation requires both an event scope and an event type. Older events may have no type until edited, and must be assigned one when edited. Explain product relationships and visibility based on the actual UI.
- **Activities and evidence:** Explain creating and updating activities, their relationship to projects/events, status and completion, and uploading/viewing/removing evidence. Project completion is the rounded percentage of completed activities; it is zero when there are no activities.
- **Files:** File names are checked for exact duplicates, including case. A duplicate is rejected even if it is included twice in one upload. Checks cover activity evidence and product files within a project or event; event checks also cover files of products linked to that event. The same file name is allowed in unrelated projects or events. Verify per-file upload size/type limits in the UI.
- **Personal certifications:** Authenticated users can register their own certification with academy, issuer, software, level, issue date, and a PDF file. The PDF limit is 5 MiB. Issue dates cannot be later than today in the `America/Mexico_City` time zone. Users see their own records; administrators can see all records. Explain available catalog choices and downloading the user's PDF.
- **Dashboards and documents:** Explain the user-visible dashboards, notifications, metrics, and documents. Do not imply that metrics are historical snapshots: project participant metrics use current membership selections, and count selected active participants (or, without a team, the owner and individual participants) once per qualifying project. Qualifying projects are visible, first- or finally validated, and have a start date in the selected period.

## Administrator Guide: additional topics

- **Users and permissions:** Explain user search/management and the distinction between administrators, regular users, team/project creators or leaders, and users authorized to validate elements. Describe only actions actually available to each role. The creator and current leader can manage a team; former leaders lose those management permissions. The creator and current project leader can manage a project.
- **Team leadership:** The team creator is the default leader, including for older teams without a saved leader. The creator, current leader, or an administrator can assign an active team owner/member as leader. Assign a replacement before removing the current leader or changing their role to collaborator.
- **Project leadership and team changes:** The creator is the default project leader when no leader is stored. The creator/current leader can assign an active, selected participant as leader or explicitly clear the leader. A new team-linked project has no leader if its creator is not an active team participant. Reassign or clear the leader before deselecting/removing that participant. Clear the project leader and remove individual participants before changing or unlinking the team. A team with linked projects cannot be deleted until those projects are unlinked.
- **Project participant administration:** Describe the project member-selection controls, the owner/admin permissions, the restrictions after final validation or closure, and the requirement to keep at least one active team member selected. Changing a project's team clears exclusions from the old team's members. The owner is always selected if they are an active team member, including for older projects with a prior exclusion.
- **Catalogs:** Administrators can add, rename, and delete academy, issuer, and software choices for certifications. Existing certifications keep their original names after a catalog change or deletion. Deleted initial choices are not automatically restored.
- **Certification records and validation:** Separate individual certification records from administrator-created certification recognitions so readers do not confuse the workflows. The handoff notes describe certification batches: imports use CSV or XLSX with `email` and `name` columns, up to 1,000 students and 5 MiB; the chosen level applies to the batch. Batch PDFs must be named with each student's matricula (the part of the email before `@`); up to 50 PDFs, 5 MiB each and 25 MiB total are accepted. If a filename does not match or is ambiguous, the whole upload is rejected. Batches are grouped by identifier; the group belongs to the batch, and changing it affects every record in that batch. The advisor can be changed when registering/editing, but management permissions remain tied to the record creator. Verify the current UI and role gates for batch actions.
- **Certification review and metrics:** The handoff notes say new certifications and older records without validation status start in review; users with `canValidateElements` can validate or cancel validation from the queue. Editing a record, replacing its PDF, or changing the batch group returns affected records to review. Certification metrics filter by issue date; requested/completed totals count records, and advisor counts are distinct `Maestro` users. Batch records count individually. Older records retain their original owner and are treated as completed; they are not retroactively reassigned an advisor. Confirm these behaviors against the current app before documenting.
- **Administrative certification recognitions:** Administrators can create an `asesoria_certificaciones` recognition for a teacher without requiring a project. The administrator chooses `term` or `annual`, a year, and for a term a period (`C1`, `C2`, or `C3`). Including students or requested certifications is optional and defaults to off. The issue date determines the period; completed certifications are included by default. Student lists deduplicate by case-insensitive email, while completed/requested totals count records. Records need an email, and also a name if included in a student list. A PDF preview is created on creation or refresh; the DOCX download uses current data, so refresh to update the preview.
- **Constancias:** Administrators issue and refresh constancias from **Constancias**. Eligible teachers must own a project or be active, selected team/individual participants; projects under review are excluded. The administrator supplies a folio unique within the issuance year. Refresh replaces the PDF with current project/activity data while retaining the teacher, project, folio, and issue date; the teacher and project must still qualify. The project table lists active team members selected for that project, not every team member. The dashboard shows the recorded project name and whether it currently has a team; team status is unavailable if the project was deleted.
- **Constancia roles and hours:** The optional **Usar roles del equipo** setting is saved with each document and applies to refresh and DOCX download. When enabled, research groups use their designated leader/member roles; student teams use `Asesor de Proyecto`; teams without a grade use `Líder de equipo`/`Miembro de equipo`. When disabled, roles are `Líder de Proyecto` and `Miembro Desarrollador de Proyecto`. If the teacher is not an active selected team member or the project has no team, project roles apply. Legacy documents default to project roles when regenerated. Recommended hours default to 6 for project/selected team leaders and 3 for members/advisers unless manually specified. Changing a leader does not alter an already-stored PDF until it is refreshed; a downloaded editable DOCX uses current data.
- **File and document administration:** Explain the administrative file dashboard, including access to constancia PDFs and completed certification PDFs where permitted. Do not promise that refreshing a document updates its stored PDF unless the documented refresh action is performed.

## Source material and focused review

Start with these documents:

- [Main README](../README.md) - platform overview, duplicate-file behavior, and environment/security notes.
- [API README](../apps/api/README.md) - business rules for projects, teams, certifications, constancias, metrics, and administrative constraints.
- [Web README](../apps/web/README.md) - frontend structure and route organization.
- [Executive handoff](handoff.md) - additional certification batch and validation details.

Then inspect the relevant user and admin screens, forms, and API authorization/validation logic rather than reading the entire repository indiscriminately:

- Web routes: `apps/web/app/(dashboard)/user/` and `apps/web/app/(dashboard)/admin/`.
- Web forms and feature components: `apps/web/src/components/forms/`, `apps/web/src/components/pages/`, and the related project, team, event, activity, product, certification, file, and dashboard components under `apps/web/src/components/`.
- API modules: `apps/api/src/auth/`, `users/`, `teams/`, `projects/`, `events/`, `activities/`, `products/`, `standalone-products/`, `certifications/`, `documents/`, `catalogs/`, `files/`, and `dashboard/`.

Treat internal API or deployment details as administrator/operator material only if the requested audience includes technical operators. For example, the official one-page PDF letterhead must be available to the API before building its Docker image; a missing/invalid letterhead blocks constancia issuance. Keep this out of the regular User Guide.

## Final quality check for both guides

- Keep the User Guide and Administrator Guide separate, but use consistent names for records, roles, and statuses.
- For each procedure, state who can do it, where to start, prerequisites, steps, result, and relevant restrictions.
- Distinguish current UI behavior from historical/legacy-record behavior.
- Explain the difference between a saved PDF preview and a DOCX generated from current data where relevant.
- Do not expose secrets, internal credentials, or real personal/student data in examples.
- Add screenshots only from a safe, non-production environment and avoid showing personal data.
- End with a short list of any fields, permissions, or workflows that could not be verified and need confirmation from the platform owner.
