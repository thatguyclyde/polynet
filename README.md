# PolyNet

PolyNet is a campus community app for students. Students share posts, find people with skills, buy and sell on a campus marketplace, and message each other, all in one place. It is a mobile-first web app with an Instagram-inspired look in both light and dark mode, built with React and Vite and backed by Supabase (auth, database, storage). It is designed to work across many campuses, each with its own community and the option to share with all of them.

## Features

### Home feed
- Posts with optional photos, likes and comments
- Four categories: Question, Lost & Found, Services and Event, with a filter to browse each one
- Shareable links that open straight to a post
- Posts disappear after 7 days; admin posts never expire
- Report any post, and delete your own

### Skills
- Search for someone who can help, with matching that forgives typos
- 20 featured skills always shown first, followed by skills students add themselves
- Category filters, sort options and recommendation counts
- Open a student's profile and message them

Featured skills, in order: Massaging, Baking & Food Sales, Braiding & Hair Styling, Makeup, Nails, Graphic Design, Video Editing, Photography, Social Media Management, Website Development, Phone Repair, Laptop Repair & Setup, Tailoring & Alterations, Thrifting & Reselling, CV & Application Writing, Deliveries, Typing, Printing & Binding, Car Wash & Detailing, DJ & MC Services, Event Decor.

### Polymart
- Campus marketplace with listings, categories and image galleries
- Message a seller directly from a listing
- Long-press a listing to report it
- Manage your own listings and mark them as sold

### Chats
- One-to-one messaging with message requests (keep or delete)
- Delete chats or single messages, block users, and report conversations
- Unread badges and a jump-to-latest button

### Campuses
- A campus switch on Home, Skills and Polymart: My campus or All campuses
- Posts and listings stay on the author's campus unless shared with all campuses

### Profile
- Editable profile with skills, social links and a WhatsApp number
- Settings, blocked users, and About / Privacy pages
- Admin accounts carry a verified badge

### Moderation (founder and admins)
- Reports screen with Open, Resolved and All filters
- A View button on every report:
  - Posts open in the feed and are highlighted
  - Listings open in Polymart
  - Chats show the last messages saved when the report was filed, so private conversations stay private
- Mark reports resolved or reopen them
- Notify Me sends the report details to WhatsApp
- If reports fail to load, the screen shows the error with a Retry button

### App experience
- Sign up with email confirmation, password reset, onboarding, Terms & Conditions and an intro walkthrough
- Notifications and a push prompt
- Installable on your phone like an app
- Swipe between the main tabs; swiping is switched off while you browse a skill's results and on the skill filter row, so you can't change tabs by accident
- Phone back button closes the top layer first (sheets, viewers, threads) instead of leaving the app

## Tech stack

- [React 19](https://react.dev/) + [Vite](https://vitejs.dev/)
- [Supabase](https://supabase.com/) for auth, Postgres database and file storage
- [framer-motion](https://www.framer.com/motion/) for animation
- [lucide-react](https://lucide.dev/) icons
- [Oxlint](https://oxc.rs/) for linting

## Getting started

### Prerequisites

- Node.js 20.19+ or 22.12+
- A Supabase project

### Install

```bash
npm install
```

### Configure Supabase

The Supabase URL and publishable anon key live in [`src/supabase.js`](src/supabase.js). If you are pointing this checkout at a different Supabase project, update the `supabaseUrl` and `supabaseAnonKey` values there.

Your Supabase project needs:

- **Tables**: `profiles`, `skills`, `feed_posts`, `post_likes`, `feed_comments`, `marketplace_listings`, `conversations`, `chat_messages`, `blocked_users`, `reports`, `notifications`, `push_subscriptions`, `storage_usage`, and the `recommendation_counts` view. The full base schema is not yet in this repo.
- **Storage buckets** (public): `avatars`, `post-images`, `marketplace-images`.
- **Row-level security**: turned on. Admin accounts (`is_admin`) must be allowed to read the `reports` table, or the Reports screen will show an error.
- **Photo allowance**: each user gets 20 MB of photo storage, tracked in `storage_usage`.

### Database, environment and functions

1. Run your earlier SQL to create the base tables. For an existing project, apply `supabase/migrations/20261226000000_notification_delivery.sql` if it has not already been applied; for a fresh project, run the notification migrations in timestamp order. Do not rerun migrations already applied. The delivery migration adds `notifications.read_at` and the RLS-protected `push_subscriptions` table.
2. Set `VITE_VAPID_PUBLIC_KEY` in `.env.local` and in Vercel.
3. Set the function secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `PUSH_WEBHOOK_SECRET`.
4. Deploy with `supabase functions deploy send-push` and `supabase functions deploy delete-account`. `send-push` disables platform JWT verification in `supabase/config.toml` and authenticates the webhook with `x-webhook-secret`.
5. Add a Database Webhook on inserts into `notifications` that calls `send-push` with the `x-webhook-secret` header set to the same `PUSH_WEBHOOK_SECRET`.
6. Redeploy the Vercel app after setting or changing `VITE_VAPID_PUBLIC_KEY`; it is embedded in the client build.

### Run

```bash
npm run dev       # start the dev server
npm run build     # production build
npm run preview   # preview the production build
npm run lint      # run oxlint
npm test          # run tests
```

## Project structure

```
src/
  App.jsx                 # auth, onboarding gate, tab routing, bottom nav, notifications
  SplashScreen.jsx        # launch splash
  AuthScreen.jsx          # sign in / sign up
  ResetPasswordScreen.jsx # password recovery
  Onboarding.jsx          # first-run profile + skills setup
  TermsScreen.jsx         # Terms & Conditions
  Walkthrough.jsx         # first-run feature tour
  Feed.jsx                # Home: posts, comments, likes, composer
  SkillSearch.jsx         # Skills: browse and search
  Polymart.jsx            # marketplace
  Chats.jsx               # inbox + chat threads
  Profile.jsx             # own profile, settings, about/privacy
  ReportsScreen.jsx       # founder's moderation screen
  PublicProfileCard.jsx   # another student's profile card
  CampusSwitch.jsx        # My campus / All campuses toggle
  InstallPopup.jsx        # install-as-app prompt
  PushPrompt.jsx          # notification permission prompt
  notifications.js        # create / fetch / mark-read notifications
  screenCache.js          # short-lived cache so tabs open instantly
  authRecovery.js         # recovery from expired sessions
  UseBackClose.js         # phone back button handling
  DisplayName.js          # name and admin-title display helper
  ThemeContext.jsx        # light/dark theme provider
  Skeleton.jsx            # loading placeholders
  Icon.jsx                # inline SVG icon set
  supabase.js             # Supabase client
supabase/
  migrations/                 # database changes
  functions/                  # send-push, delete-account
```

## Roadmap

- Roll out to more campuses
- Add more featured skills as students list them

## License

All rights reserved. This code is proprietary and not licensed for reuse, modification, or redistribution without permission.
