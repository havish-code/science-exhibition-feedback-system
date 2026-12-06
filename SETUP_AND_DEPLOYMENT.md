# School Science Exhibition Feedback System — Student Setup & Deployment Guide

This guide explains how to configure EmailJS, customize your School & Project Name, print your stall QR poster, and deploy the site for your 1–2 day Science Exhibition.

---

## 1. Firebase Database & Security (Already Provisioned!)

- **Firestore Database** and **Google Sign-In Authentication** are already connected via `firebase-applet-config.json`.
- **Hardened Security Rules** (`firestore.rules`) are deployed:
  - **Visitors** can submit feedback without logging in, providing an email, or giving a phone number.
  - **Visitors cannot read, list, edit, or delete** any feedback entries.
  - **Only the authorized Science Teacher** (signed in with Google) can open the Admin Dashboard, view statistics, export CSV, or change settings.

---

## 2. Setting Up EmailJS (5 Minutes, Free Tier)

1. Go to [https://www.emailjs.com/](https://www.emailjs.com/) and create a free account.
2. Click **Email Services -> Add New Service**, connect Gmail (or your school email provider), and copy the **Service ID** (e.g. `service_abc123`).
3. Click **Email Templates -> Create New Template**:
   - Set **Subject**: `New Science Exhibition Feedback ({{star_rating}}) — {{project_name}}`
   - Set **To Email**: your Science Teacher's email address (or `{{to_email}}`)
   - Switch to **Source Code (`<>`)** and paste the HTML from `docs/emailjs-template.html` (or copy it directly from the Admin Dashboard -> **Settings** tab).
   - Save and copy the **Template ID** (e.g. `template_xyz789`).
4. Click **Account -> General** and copy your **Public Key** (never paste your Private Key into frontend code).
5. Open your app -> click **Teacher Admin** -> sign in with Google -> open the **Settings** tab:
   - Enter your **School Name**, **Exhibition Heading**, **Project Name**, **Science Teacher Email**, **Service ID**, **Template ID**, and **Public Key**.
   - Click **Save Settings**, then click **Send Test Email** to confirm your teacher receives it!

*(Alternatively, you can place those values into `.env` using `.env.example` as a template.)*

---

## 3. Generating & Printing Your Exhibition Stall QR Poster

1. Sign in to **Teacher Admin** and open the **QR Poster** tab.
2. Confirm the **Deployed Website URL** points to your live website URL (it fills in automatically).
3. Click **Download QR Code (PNG)** for just the code, or **Download Printable Poster (PNG)** / **Print Stall Poster** for a ready-to-print A4/Letter poster featuring:
   - Your School Name, Exhibition Title, and Project Name
   - *"SCAN TO SHARE YOUR FEEDBACK"*
   - *"Your feedback helps us improve!"*
4. Test the printed poster with both an Android and an iPhone camera before the exhibition starts.

---

## 4. Optional: Deploying to Firebase Hosting

If you want to host the built project on Firebase Hosting outside AI Studio:

```bash
npm install
npm run build
npm install -g firebase-tools
firebase login
firebase use <YOUR_FIREBASE_PROJECT_ID>
firebase deploy
```
