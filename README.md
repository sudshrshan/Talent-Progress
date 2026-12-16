# HR Consulting Website

Zero-dependency Node.js site: public website + contact API + password-protected admin.

## Run
    cp .env.example .env     # set ADMIN_PASSWORD
    npm start                # http://localhost:3000

## Admin (`/admin`, first login: ADMIN_USER / ADMIN_PASSWORD from .env)
- **Applications:** resumes (PDF, DOC, DOCX, up to 5 MB) sent from the Careers section. Resumes are private and can only be downloaded by a logged-in admin.
- **Job openings:** add or remove roles shown on the website's Careers section. Visitors can apply to a role or share a resume for future roles.
- **Notices and PDFs:** publish a notice with an optional PDF (max 15 MB). It shows on the website immediately under "Latest updates", with a bell badge for returning visitors and Download / View buttons for the PDF. Deleting a notice also deletes its PDF.
- **Messages:** everything sent through the contact form, with a "Draft a reply with AI" link on each message.
- **Applications:** resumes (PDF, DOC, DOCX, up to 5 MB) sent from the Careers section. Resumes are private and can only be downloaded by a logged-in admin.
- **Job openings:** add or remove roles shown on the website's Careers section. Visitors can apply to a role or share a resume for future roles.
- **Notices and PDFs:** also has an "AI suggestions" box that opens an AI assistant with a ready-made request (change `AI_URL` in `public/admin.html` to use a different assistant).
- **Settings:** set the website contact email and the WhatsApp, LinkedIn, X and Instagram links (shown as logo icons in the contact area and footer, plus a floating WhatsApp button; an icon stays hidden until you fill in its link), and change the admin user ID and password. The new login is stored hashed in `data/admin.json` and replaces the .env login. If you forget it, delete `data/admin.json` and restart: the .env login works again.
- After 20 failed logins an IP is locked out for 10 minutes.

## Data
Everything is stored in `data/` (including `resumes/`, `jobs.json`, `applications.json`, `site.json`) (`enquiries.json`, `notices.json`, `uploads/`). Back this folder up, and use a persistent disk when deploying. Serve over HTTPS because admin uses Basic auth.

Edit copy in `public/index.html` (firm name, services, contact email).
