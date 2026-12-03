# KaraiSer – Website Redesign & Brand Alignment Plan

Transform **KaraiSer** into a cohesive, production-grade digital product faithfully modeled after your uploaded PPT template (`Screenshot_2026-12-02_215802_7bb9d5ab.png`), featuring a dedicated product landing page, an updated login experience with your newly uploaded image (`Screenshot_2026-12-02_220003_f8541976.png`), a color-adapted **KaraiSer** logo, and full visual alignment across the 5-module workspace—while keeping all existing algorithms, data, routes, and authentication logic 100% untouched.

---

## 1. Inspection Findings (Existing Codebase, Logo, Login Image & PPT)

### Current Frontend & Assets Identified
- **Current Theme**: The existing app currently uses an older dark-black + orange (`#F97316`) Zonar theme mixed with legacy warm-cream (`#E8DCCF` / `#F4EDE4`) styles inside dashboard sections.
- **Current Landing & Login Flow**: Unauthenticated users land directly on `AuthScreen`, which currently embeds a "System Architecture 01–03" diagram card and uses `/assets/flood-rescue.jpg` (`511×702` JPEG) as a low-opacity background image.
- **Current KaraiSer Logo**: Stored in `/public/assets/` (`karaiser-logo-light.png`, `karaiser-logo-dark.png`, `karaiser-mark-light.png`). The symbol is a distinctive uppercase **K** featuring a house-roof peak on its left stem, a location pin cutout inside the stem, and layered flood-wave bands across the **K**, paired with the **`araiSer`** wordmark—currently tinted in warm beige/slate (`#C4B5A0` / `#3B342C`).
- **Newly Uploaded Login Image**: `/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png` (`641×418` RGBA PNG) depicting two flood rescue responders in high-visibility orange gear wading through floodwater toward a residence.

---

## 2. Extracted PPT Design System (`Screenshot_2026-12-02_215802_7bb9d5ab.png`)

| Design Token | PPT Specification | Web Application Mapping |
| :--- | :--- | :--- |
| **Dark Surface** | Deep Obsidian-Forest (`#0B0F0D` / `#111614`) | Hero, dark showcase bands, workspace shell, dark cards (`#151B18`) |
| **Light Surface** | Crisp Clean White (`#FFFFFF` / `#F7FAF8`) | Alternating capability & highlight sections, high-contrast summary cards |
| **Primary Accent** | Vibrant Emerald (`#10B981`) → Forest (`#047857`) → Deep Pine (`#022C22`) gradients | Gradient CTA pills, layered squircle accent frames, active indicators, focus rings |
| **Text on Dark** | Pure White (`#FFFFFF`), Mint-Gray (`#A3B1AA`), Emerald highlight (`#10B981`) | Two-tone headlines (`WHITE` + `EMERALD`), high-contrast body text |
| **Text on Light** | Deep Charcoal (`#0F1714`), Slate-Forest (`#47554E`), Emerald (`#059669`) | Two-tone light-section headlines (`CHARCOAL` + `EMERALD`) |
| **Typography** | Bold geometric uppercase display + clean geometric sans body | `Outfit` (800/900 display) + `Plus Jakarta Sans` (400/500/600 body) + `JetBrains Mono` (tabular metrics & coordinates only) |
| **Shapes & Motifs** | Smooth emerald-gradient squircle backdrops (`16px–24px`), rounded photography frames, gradient capsule pills & accent bars (`rounded-full`) | Layered emerald squircles behind imagery, capsule CTAs, clean 1px emerald-tinted borders |
| **Data Semantics** | Strictly preserved for hazard clarity | Red (`#EF4444`), Orange (`#F97316`), Amber (`#F59E0B`), Yellow (`#EAB308`), Emerald (`#10B981`) inside maps/risk tables only |

---

## 3. Logo & Login Image Update Strategy

### KaraiSer Logo Adaptation
- **Symbol & Proportions Preserved**: Retain the exact recognizable **K** with house-roof apex, location-pin cutout, horizontal wave bands, and **`araiSer`** letterforms—zero symbol redesign or stretching.
- **PPT Color Adaptation**: Render crisp dark-mode and light-mode variants inside `KaraiSerLogo`:
  - **Dark Backgrounds**: Emerald-gradient wave bands (`#34D399` → `#10B981` → `#059669`) on the **K** mark paired with pure white **`arai`** and emerald **`Ser`** wordmark.
  - **Light Backgrounds**: Deep forest-emerald (`#064E3B` → `#059669`) on the **K** mark paired with deep charcoal **`arai`** and emerald **`Ser`** wordmark.
- **Consistent Placement**: Applied across the landing navbar, authentication screen, loading screen, and collapsible workspace sidebar.

### Login Image Replacement (`/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png`)
- **Complete Removal of Old Image**: Remove `/assets/flood-rescue.jpg` from `AuthScreen`.
- **Transparent & Proportional Integration**: Mount `/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png` with a strictly transparent container (`bg-transparent`), original `641:418` aspect ratio preserved (`object-contain`), no unwanted opaque card backing behind transparent areas, and subtle emerald radial rim glow + gentle float motion layered against a PPT-style dark emerald squircle motif in the background.

---

## 4. Website Redesign Plan (Landing Page, Auth & Workspace)

```
┌───────────────────────────┐     "Launch Portal / Sign In"     ┌─────────────────────────────┐
│   Public Landing Page     │ ────────────────────────────────► │  AuthScreen (Sign In / Up)  │
│  (Dark / White PPT Flow)  │ ◄──────────────────────────────── │  + New Transparent Image    │
└───────────────────────────┘        "Back to Overview"         └──────────────┬──────────────┘
                                                                               │ AuthContext
                                                                               ▼
                                                                ┌─────────────────────────────┐
                                                                │  KaraiSer Workspace Shell   │
                                                                │  (5 Existing Modules, Live  │
                                                                │   Algorithms Preserved)     │
                                                                └─────────────────────────────┘
```

### A. Public Product Landing Page (New)
- **Navigation Bar**: Clean single-row 3-zone header — KaraiSer logo (left), concise section links (`Capabilities`, `Coverage`, `Operations`, `Access`), and 1 primary emerald gradient CTA (`Operator Sign In`).
- **Hero Section (Dark Obsidian + Emerald)**: Bold two-tone uppercase headline (*"INTELLIGENT FLOOD RESPONSE & ADAPTIVE RELOCATION"*), concise product narrative focused on protecting communities across Chennai District, primary CTA (`Access Command Portal`) + secondary smooth-scroll CTA (`Explore Capabilities`), and a PPT-style layered emerald-gradient squircle showcase frame featuring field imagery (zero technical architecture flowcharts or backend diagrams).
- **Capabilities Section (Alternating Crisp White)**: Asymmetric editorial grid with emerald-gradient squircle accents highlighting KaraiSer's 4 real product benefits:
  1. Early Red Zone Identification & Inundation Scoring
  2. Vulnerable Household & Priority Triage
  3. Carrying-Capacity-Safe Shelter Matching & Adaptive Evacuation Routing
  4. Tamper-Evident Offline QR Relocation Passes
- **Operational Impact & Readiness (Dark Obsidian)**: Quantified district coverage highlights, shelter & route readiness previews, and real workflow clarity—without fake telemetry tickers or system diagrams.
- **Final Call-to-Action & Footer (White → Dark)**: Clean operator portal entry CTA and grounded footer with KaraiSer brand mark, section links, and copyright.

### B. Redesigned Authentication UI (`AuthScreen`)
- **Split PPT Layout**: Left column showcases the newly uploaded rescue image (`/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png`) with preserved transparency/proportions alongside concise mission context and a clean "← Back to Landing Page" navigation action; right column presents the sleek obsidian glass form card with emerald top accent.
- **Interactive Auth Controls**: Preserves 100% of `AuthContext` (`login`, `signup`, `requestPasswordReset`, `completePasswordReset`, `rememberMe`, and demo quick-sign-in `operator@karaiser.in / karaiser2026`), enhanced with smooth tab transitions, focus rings, password visibility toggles, inline validation, and loading/error/success feedback.

### C. Workspace & Dashboard Visual Harmonization
- Restyle `BrandedLoader`, `DashboardShell`, `SimulationBar`, `ChennaiMap`, and all 5 operational modules (`CommandCentre`, `HazardIntelligence`, `RelocationAssessment`, `ShelterEvacuation`, `EmergencyOperations`) so every leftover orange/warm-cream token is replaced with the cohesive PPT Emerald Green + Dark Obsidian / Crisp White system, tabular numerals, smooth Framer Motion transitions, and full desktop/tablet/mobile responsiveness—without altering any algorithm, state shape, or calculation.

---

## 5. Exact Frontend Files to Create & Modify

| File Path | Planned Change |
| :--- | :--- |
| `index.html` | Update Google Fonts (`Outfit`, `Plus Jakarta Sans`, `JetBrains Mono`) and `#0b0f0d` base background |
| `src/index.css` | Replace orange/Zonar CSS tokens with the PPT Emerald Green (`#10B981` / `#059669`) + Obsidian (`#0B0F0D`) + White (`#FFFFFF`) design system, squircle/pill utilities, inputs, and buttons |
| `src/components/KaraiSerLogo.tsx` | Adapt logo colors for dark and light backgrounds while preserving the exact K-house-pin-waves symbol and `araiSer` proportions |
| `src/components/LandingPage.tsx` | *(New file)* Build the responsive, PPT-inspired public product landing page |
| `src/components/AuthScreen.tsx` | Replace `/assets/flood-rescue.jpg` with `/assets/aistudio/Screenshot_2026-12-02_220003_f8541976.png` (preserving transparency & proportions), apply PPT emerald styling, and keep all `AuthContext` logic intact |
| `src/components/BrandedLoader.tsx` | Update loading screen visuals to match the dark obsidian + emerald PPT palette |
| `src/App.tsx` | Wire `LandingPage` ↔ `AuthScreen` transition in `RootGate` and restyle `DashboardShell` sidebar/header to PPT emerald/obsidian tokens |
| `src/components/SimulationBar.tsx` | Restyle simulation presets and range sliders to PPT emerald tokens |
| `src/components/ChennaiMap.tsx` | Restyle map container, view toggle, and legend to PPT emerald/obsidian tokens |
| `src/sections/CommandCentre.tsx` | Align KPI cards, priority zone list, and Recharts styling to PPT emerald/white/dark tokens |
| `src/sections/HazardIntelligence.tsx` | Align Red Zone evaluation table, factor breakdown cards, and charts to PPT tokens |
| `src/sections/RelocationAssessment.tsx` | Align filter tabs, habitation cards, and vulnerability breakdowns to PPT tokens |
| `src/sections/ShelterEvacuation.tsx` | Align shelter capacity cards, A\*/D\* Lite routing panel, and MCMF allocation view to PPT tokens |
| `src/sections/EmergencyOperations.tsx` | Align offline QR pass issuance, verification, sync queue, and print report styling to PPT tokens |

### Untouched Files (Strictly Preserved)
- `src/algorithms/*` (`hazardEngine.ts`, `shelterCapacity.ts`, `roadNetwork.ts`, `routingAStar.ts`, `routingDStarLite.ts`, `allocationMCMF.ts`, `offlinePass.ts`, `geoUtils.ts`)
- `src/context/*` (`AuthContext.tsx`, `AazhisentraContext.tsx`)
- `src/data/chennaiData.ts`, `src/types/aazhisentra.ts`, `src/utils/riskStyles.ts`
