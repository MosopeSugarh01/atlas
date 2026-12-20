# Atlas HR Platform — Phase 0: Technical Foundation

Atlas is an AI-powered HR management and employee self-service platform designed for growing organizations (50–300 employees).

This repository contains **Phase 0 — Technical Foundation**, establishing the secure multi-tenant modular monolith, PostgreSQL Row-Level Security (RLS), Supabase SSR authentication, server-side RBAC, and role-aware navigation shells.

---

## 1. Technology Stack

- **Framework**: [Next.js 14 App Router](https://nextjs.org/) (Server Components, Server Actions, Route Handlers)
- **Language**: [TypeScript](https://www.typescriptlang.org/) (Strict mode enabled)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) with custom design system tokens
- **Components**: [shadcn/ui](https://ui.shadcn.com/) primitives built on [Radix UI](https://www.radix-ui.com/)
- **Database & Auth**: [Supabase](https://supabase.com/) PostgreSQL + Supabase Auth (`@supabase/ssr`)
- **Security**: PostgreSQL Row-Level Security (RLS) with Security Definer helper functions
- **Testing**: [Vitest](https://vitest.dev/) + React Testing Library

---

## 2. Architecture & Directory Layout

Atlas uses a **modular monolith** architecture with domain logic encapsulated inside `features/`:

```
atlas/
├── app/                      # Next.js App Router (pages, layouts, route handlers)
│   ├── (auth)/               # Public auth routes (login, signup, forgot/reset password)
│   ├── (dashboard)/          # Protected routes with role-aware dashboard shells
│   ├── api/                  # API routes (healthcheck, etc.)
│   ├── globals.css           # Design tokens & Tailwind layers
│   └── layout.tsx            # Root HTML layout with providers
├── components/               # Reusable UI & Layout components
│   ├── ui/                   # Primitive design system components (Button, Card, Dialog, etc.)
│   ├── layout/               # Shell layout, Sidebar, Header, MobileNav
│   ├── navigation/           # SidebarNav, UserNav
│   └── shared/               # StatCard, LoadingState, EmptyState
├── features/                 # Modular domain logic
│   └── auth/                 # Authentication actions, forms, and schemas
├── lib/                      # Shared core libraries and utilities
│   ├── auth/                 # Server session loader & permission guards
│   ├── navigation/           # Route definitions and role filtering matrix
│   ├── permissions/          # RBAC resolution and evaluation engine
│   ├── supabase/             # Browser, Server, Middleware, and Admin Supabase clients
│   ├── utils/                # cn, formatting, and error sanitization
│   └── validation/           # Zod form schemas
├── types/                    # Core TypeScript definitions
│   ├── database.types.ts     # PostgreSQL database interfaces
│   ├── auth.types.ts         # Session & user data types
│   ├── permissions.types.ts  # Permission keys & role matrices
│   └── navigation.types.ts   # Navigation interfaces
├── supabase/                 # Database migrations and seed fixtures
│   ├── migrations/           # Versioned SQL migrations (schema & RLS)
│   ├── seed/                 # Permissions, system roles, and baseline data
│   └── config.toml           # Supabase CLI local configuration
└── tests/                    # Automated testing suite
    ├── unit/                 # RBAC, validation, navigation tests
    └── security/             # Tenant isolation & security tests
```

---

## 3. Core Database Schema & Multi-Tenancy

The PostgreSQL schema enforces strict tenant boundaries:

1. **`organizations`**: Tenants/Workspaces (`id`, `name`, `slug`, `status`, `country`, `timezone`).
2. **`profiles`**: Connected to `auth.users(id)` and scoped to an `organization_id`.
3. **`departments`**: Organizational units within a tenant (`organization_id`, `name`, `head_id`).
4. **`employees`**: Independent HR employee records (`organization_id`, `user_id`, `job_title`, `department_id`, `manager_id`).
5. **`roles`**: System roles (`organization_admin`, `hr_admin`, `manager`, `employee`) and tenant custom roles.
6. **`permissions`**: Granular platform permissions (`employees.view`, `leave.manage`, etc.).
7. **`role_permissions`**: Maps permissions to roles.
8. **`profile_roles`**: Many-to-many role assignments for user profiles.

### PostgreSQL Row-Level Security (RLS)
All database tables have RLS enabled. Tenant isolation is guaranteed via `SECURITY DEFINER` helper functions:
```sql
CREATE OR REPLACE FUNCTION public.auth_org_id()
RETURNS UUID AS $$
    SELECT organization_id FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
```

---

## 4. Getting Started Locally

### Prerequisites
- Node.js 18+ (tested on Node v20/v22)
- npm 9+

### 1. Clone and Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and configure your Supabase instance:
```bash
cp .env.example .env.local
```

Fill in:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Run Database Migrations
If using the Supabase CLI locally:
```bash
npx supabase start
npx supabase db reset
```
Or execute the SQL scripts directly in your Supabase SQL Editor in order:
1. `supabase/migrations/20260101000000_phase0_init.sql`
2. `supabase/migrations/20260101000001_phase0_rls.sql`
3. `supabase/seed/seed.sql`

### Invitation Emails (hosted Supabase project)
Employee invitations only work when two email templates link to `/auth/confirm`. In the Supabase dashboard, open **Authentication → Emails → Templates** and replace `{{ .ConfirmationURL }}` in each link:

| Template | Link to use |
| --- | --- |
| Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` |
| Magic Link | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` |

**Authentication → URL Configuration → Site URL** must be the address of this app, with no trailing slash. The local Supabase stack reads the same templates from `supabase/templates`.

### Onboarding documents
Phase 3 stores onboarding uploads in the private Supabase Storage bucket `onboarding-documents`. Apply `supabase/migrations/20260110000000_phase3_onboarding.sql` before using checklists. Account activation moves an invited employee to `onboarding`. HR marks onboarding complete to set the employee `active`.

### Leave management
Phase 4 stores leave types, holidays, balances, requests, and request history. Apply `supabase/migrations/20260111000000_phase4_leave.sql` before using leave. Duration excludes weekends and organization holidays. Leave status changes also appear in the Phase 8 notification center.

### HR requests
Phase 5 stores HR request categories, tickets, attachments, and ticket history. Apply `supabase/migrations/20260112000000_phase5_hr_requests.sql` before using the queue. Attachments live in the private `hr-request-attachments` bucket. Ticket status changes also appear in the Phase 8 notification center.

### Knowledge store
Phase 6 stores company documents, version history, and access policies. Apply `supabase/migrations/20260113000000_phase6_knowledge_store.sql` before using Documents & Knowledge. Files live in the private `knowledge-documents` bucket. Employees can search and open only authorized current versions. Vector indexing and the AI assistant stay in Phase 7.

### Communication
Phase 8 stores announcements, the in-app notification log, and notification preferences. Apply `supabase/migrations/20260114000000_phase8_communication.sql` before using Announcements or Notifications. HR can draft, target, schedule, publish, and archive announcements. Employees see relevant published announcements on the dashboard. Workflow events write a persistent notification log. Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` to send transactional email; in-app notifications still work without them. Critical broadcasts create an immediate in-app alert.

### Analytics and audit
Phase 9 adds operational analytics, role dashboards with live counts, and an append-only audit log. Apply `supabase/migrations/20260115000000_phase9_analytics_audit.sql` before using Analytics or Audit Logs. HR and organization admins see organization-wide metrics. Managers see the same reports scoped to their direct team. Organization admins can review administrative updates, profile edits, leave approvals, and role changes.

### AI assistant
Phase 7 indexes the current authorized knowledge versions and adds Ask Atlas. Apply `supabase/migrations/20260116000000_phase7_ai_layer.sql` before using the assistant. Retrieval is tenant-scoped and permission-aware. Answers cite source documents and say when information is unavailable. Leave requests and HR announcements prepared in chat run only after explicit confirmation. Set `AI_PROVIDER_API_KEY` to use OpenAI or Anthropic. Without a key, Ask Atlas still answers from authorized documents and personal leave context.

### 4. Start Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 5. Running Automated Tests

Run the test suite with Vitest:
```bash
npm run test
```

---

## 6. Phase 0 Acceptance Status

| Acceptance Criterion | Status |
|---|---|
| Next.js App Router & TypeScript initialized | ✅ Complete |
| Tailwind CSS & shadcn/ui configured | ✅ Complete |
| Multi-tenant database schema & migrations | ✅ Complete |
| Supabase Auth SSR & Route Protection | ✅ Complete |
| PostgreSQL Row-Level Security policies | ✅ Complete |
| Four Core System Roles & Permissions | ✅ Complete |
| Server-side Authorization & RBAC | ✅ Complete |
| Role-Aware Navigation & Dashboard Shells | ✅ Complete |
| Unit & Security Tests Passing | ✅ Complete |
