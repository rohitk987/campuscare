# BMSIT email verification and current-student access

The application requires an exact BMSIT email domain, approved current enrollment or explicitly approved staff access, and a code delivered to that mailbox. Successful OTP verification creates the CampusCare sign-in session; no ChatGPT account or separate platform sign-in is required. An email prefix or admission year is never treated as proof of enrollment.

## Email delivery setup

The pilot can send through Gmail with Google OAuth, without buying or verifying a sender domain. Configure runtime values through hosting environment management, never in Git or `.openai/hosting.json`:

| Key | Required value |
| --- | --- |
| `BMSIT_ADMIN_EMAIL` | `24ug1bybs030@bmsit.in`, the designated setup administrator |
| `OTP_HMAC_SECRET` | A securely generated secret of at least 32 characters; already configured for the hosted pilot |
| `OTP_MAIL_PROVIDER` | `gmail` for the current pilot |
| `GMAIL_SENDER_EMAIL` | `24ug1bybs030@bmsit.in`, the selected pilot sender |
| `GMAIL_CLIENT_ID` | The Google Desktop app OAuth client ID |
| `GMAIL_CLIENT_SECRET` | The matching OAuth client secret; store as a secret |
| `GMAIL_REFRESH_TOKEN` | The authorized sender's offline refresh token; store as a secret |

See [Gmail sender setup](GMAIL-SENDER-SETUP.md) for Google project, consent, local authorization and inbox-test steps. Gmail authorization requests `gmail.send` plus `openid email` to confirm the actual sender; it does not request inbox reading. The server confirms the verified Google sender before each send. Revoked authorization, missing permissions and provider failures keep access locked. There is no fallback to a different provider when `gmail` is selected.

The Resend adapter remains available: select `OTP_MAIL_PROVIDER=resend` (also the default when omitted), set secret `RESEND_API_KEY`, and set `OTP_FROM_EMAIL` to an approved mailbox on a [verified sending domain](https://resend.com/docs/dashboard/domains/introduction). Do not configure a college domain for Resend without its DNS owner's authorization. A testing sender is not a substitute for a verified pilot sender.

Deploy the current saved version after changing hosted environment values. Until sender configuration is present, the verification screen explains that delivery is unavailable and keeps access locked. There is no universal test OTP, development bypass or code returned by the API.

## Administrators

- **Main admin:** the member whose email is `BMSIT_ADMIN_EMAIL`, shown as **Main admin** in **People**. Only the main admin appoints, changes or removes other admins.
- **Other admins**, such as one per department, manage verifiers, maintenance workers and reporters, the student list, and locations, including facility management in **Locations** and QR labels (see [Room QR codes](QR-CODES.md)). They can't make anyone an admin or change an admin.
- **Nobody changes the main admin's access.** Other admins can't change or deactivate the main admin in **People**, can't add, edit or import the main admin's student record, and can't switch off or end the batch that record belongs to. The main admin can't change their own membership either.
- **Handing over:** as the main admin, first make the next person an admin, then set `BMSIT_ADMIN_EMAIL` to their email and redeploy. The previous main admin becomes an ordinary admin.

These rules are checked on the server for every request; the app only hides what a person can't do.

## Approve current students

1. The designated administrator enters the confirmed BMSIT address directly on CampusCare and verifies the emailed code. A ChatGPT account is not required. Initial setup access is reserved for that address; the first visitor does not become administrator.
2. Open **Student access** and add the institution-confirmed batches. Set admission year, access start date, access end date and whether the batch is enabled. Date inputs use Indian Standard Time; access ends after the selected end date.
3. Import the official college list with **Import a file** (see [Import the student list from a file](#import-the-student-list-from-a-file)), or add students one at a time with **Add student**: name, exact official email, USN, batch and enrollment status. Emails and USNs are unique within BMSIT. Search checks the full server roster by name, email or USN; use Previous/Next page for the 100-record pages. Unlisted accounts cannot request an OTP for CampusCare access.
4. Add the setup administrator's own student record if that administrator is a student. Once a student record exists, its eligibility takes precedence over an administrative role. Arrange an approved continuing administrator before that student's access ends. Only the main admin can change that record or end its batch (see [Administrators](#administrators)).
5. Use **People** to approve maintenance staff and verifiers with official college emails and appropriate site scopes. Explicitly approved staff need OTP but are not required to have a student batch. A staff member who also has an inactive student record remains blocked until the administrator corrects the verified enrollment record. When you approve someone as a reporter, or change them to reporter, and their email has no student record, a popup asks whether they may sign in without being on the student list. **Let them sign in** stores that choice for this one member (shown under their role in **People**); **Student list only** keeps the usual rule. Moving the member to a staff role clears the choice.
6. Mark graduates as `graduated`, withdrawn students as `withdrawn` and suspended students as `suspended`. Disable a whole batch when needed. No student can edit these records or access dates.

Student eligibility is checked on every protected server request, including complaint tracking and evidence access. Batch expiry therefore blocks an existing verified session without waiting for logout or a scheduled job. Membership deactivation also blocks subsequent requests, including attempts to sign in again under the same account with a changed email. Records and complaint history are retained.

## Import the student list from a file

1. In **Student access**, add the batches first. Then choose **Import a file**.
2. Choose a CSV file, or copy the rows from the spreadsheet and paste them with the column names first. From Excel, use **File → Save As → CSV UTF-8**; from Google Sheets, **File → Download → Comma-separated values**. **Download a blank template** gives the column row.
3. Columns can be in any order: `email`, `name` and `usn` are required; `batch` and `status` are optional. Common headings such as "Email ID", "Student Name" and "USN No." are recognised, and other columns, such as branch, are ignored.
4. A `batch` cell must match a batch name under **Student batches**; case and the kind of dash don't matter. Rows without one use the batch chosen in the dialog.
5. `status` is `active`, `graduated`, `withdrawn` or `suspended`. Without a status column, existing students keep their status and new students start as active. The check says how many students the file would set back to active.
6. **Check the file** lists every problem by line and saves nothing. The import button appears only when the check finds no problems.

An email already on the list updates that student's name, USN and batch; a USN that belongs to a different email is refused. Importing never deletes: students missing from the file are left as they are, so mark graduates with **Edit access** or a status column. The browser sends the rows in chunks of 500, and the server checks each chunk again and saves it whole or not at all. If an import stops part-way, import the same file again: rows already saved count as unchanged. A file can hold up to 10,000 rows and 2 MB; split larger lists into one file per batch.

## Student workflow

Enter the BMSIT email → server checks exact domain and current enrollment → receive a six-digit email code → enter the latest code → access the BMSIT workspace. Login and tracking work off campus. New reports still require the existing on-site location and fresh camera checks.

Codes expire after five minutes, are single use, and allow at most five verification attempts. Sending has a one-minute cooldown and a five-code-per-hour limit per canonical college account, including anonymous requests. The server stores only a keyed hash of the code and a hash of the eight-hour login session token. The browser token is in the Secure, HttpOnly, SameSite `__Host-campuscare-session` cookie; sign-out revokes it server-side. Identity comes exclusively from that verified session, and all protected requests recheck eligibility. Previous ChatGPT-backed verification cookies do not authenticate the new login flow; existing members and complaint history remain intact.

## Verification before admitting real users

The automated API tests use synthetic mail delivery and temporary SQLite data. They do not prove real mailbox delivery or correctness of the institution's roster.

- Configure the verified sender and test actual delivery to the designated BMSIT administrator.
- Enter institution-confirmed batch dates and approved current-student records; no real roster or graduation dates have been guessed or seeded.
- Check one approved student's successful sign-in, an unlisted account's refusal, and revocation after marking the test record inactive.
- Confirm official staff roles and campus reporting boundaries before accepting real complaints.

The native Android client shares these server restrictions, so it cannot bypass OTP. The current source clears protected state on OTP expiry and enrollment revocation, prevents stale response and cookie restoration, and revokes the OTP token on sign-out. Its sign-in WebView can display the website's verification screen and shares cookies with native requests; the **Check sign-in** control can retry after completing verification. Five access-policy unit tests and eight Android 15 device tests pass. The device tests use synthetic loopback responses and establish native state/cookie/logout behavior; they do not prove actual hosted email delivery or WebView authentication. The real-mail flow still needs validation with the configured sender and approved student records.
