import React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  Ambulance,
  ArrowRight,
  Building2,
  Cpu,
  Lock,
  MapPin,
  Radio,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { Card, StatusBadge } from "@/components/ui/Primitives";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F]">
      {/* Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#D2D2D7] bg-[#FFFFFF]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D92D20] text-white font-bold text-sm">
              RN
            </span>
            <span className="text-base font-semibold tracking-tight">RescueNet AI</span>
            <StatusBadge tone="amber">Hackathon 2027 Prototype</StatusBadge>
          </div>
          <nav className="hidden items-center gap-6 text-sm text-[#6E6E73] md:flex">
            <a href="#overview" className="hover:text-[#1D1D1F]">Overview</a>
            <a href="#how-it-works" className="hover:text-[#1D1D1F]">Workflow</a>
            <a href="#ai-detection" className="hover:text-[#1D1D1F]">AI Engine</a>
            <a href="#safety" className="hover:text-[#1D1D1F]">Safety &amp; Privacy</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0071E3] px-4 text-sm font-medium text-white hover:bg-[#0062C4]"
            >
              Operations Login <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* 1. Hero Section */}
      <section className="border-b border-[#D2D2D7] bg-[#FFFFFF]">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-2 md:items-center md:py-24">
          <div>
            <StatusBadge tone="blue">Theme 3 · Emergency Care that Saves Crash Victims</StatusBadge>
            <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#1D1D1F] sm:text-5xl">
              Every second matters. Every response counts.
            </h1>
            <p className="mt-5 text-base leading-relaxed text-[#6E6E73]">
              RescueNet AI connects smartphone motion sensing, user-confirmed SOS alerts, OSRM ambulance routing, and hospital readiness tracking into one transparent coordination platform.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#0071E3] px-5 text-sm font-medium text-white hover:bg-[#0062C4]"
              >
                Open Command Platform <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex h-11 items-center rounded-lg border border-[#D2D2D7] bg-[#FFFFFF] px-5 text-sm font-medium text-[#1D1D1F] hover:bg-[#F5F5F7]"
              >
                Explore Architecture
              </a>
            </div>
            <p className="mt-5 text-xs text-[#6E6E73]">
              Hackathon research prototype. Does not provide certified crash detection, official ambulance dispatch, or medical diagnosis.
            </p>
          </div>
          <div className="overflow-hidden rounded-xl border border-[#D2D2D7] bg-[#F5F5F7]">
            <Image
              src="https://upload.wikimedia.org/wikipedia/commons/5/56/Amrambulance.jpg"
              alt="Emergency ambulance response vehicle photographed in California"
              width={1200}
              height={800}
              className="h-80 w-full object-cover"
              priority
            />
            <div className="border-t border-[#D2D2D7] bg-[#FFFFFF] px-4 py-2.5 text-xs text-[#6E6E73]">
              Photo: Coolcaesar, Wikimedia Commons (CC BY-SA 3.0)
            </div>
          </div>
        </div>
      </section>

      {/* 2. Product Overview */}
      <section id="overview" className="mx-auto max-w-6xl px-6 py-16">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-semibold tracking-tight">One Unified Emergency Ecosystem</h2>
          <p className="mt-2 text-sm text-[#6E6E73]">
            Built so citizens, coordinators, ambulance operators, and hospital trauma teams operate on the same verified incident timeline.
          </p>
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-4">
          {[
            { icon: Smartphone, title: "Mobile Citizen App", desc: "Foreground sensor monitoring, 10 s safety confirmation, offline-resilient SOS." },
            { icon: Radio, title: "Operations Center", desc: "Live map, searchable queue, AI evidence review, and coordinator-confirmed dispatch." },
            { icon: Ambulance, title: "Ambulance Console", desc: "Road-estimated OSRM routing, status updates, and navigation handoff." },
            { icon: Building2, title: "Hospital Portal", desc: "Incoming arrival alerts, explicit acknowledgment, and timestamped capacity." },
          ].map((item) => (
            <Card key={item.title}>
              <item.icon className="h-5 w-5 text-[#0071E3]" />
              <h3 className="mt-3 text-sm font-semibold">{item.title}</h3>
              <p className="mt-1.5 text-sm text-[#6E6E73]">{item.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* 3. How RescueNet AI Works */}
      <section id="how-it-works" className="border-y border-[#D2D2D7] bg-[#FFFFFF]">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="text-2xl font-semibold tracking-tight">How RescueNet AI Works</h2>
          <p className="mt-2 text-sm text-[#6E6E73]">
            Every automated trigger passes explicit physical gates and human confirmation before escalation.
          </p>
          <div className="mt-8 grid gap-4 md:grid-cols-5">
            {[
              { step: "01", title: "Motion Capture", body: "20 Hz accelerometer, gyroscope & GPS speed collected in 60-sample windows." },
              { step: "02", title: "AI Classification", body: "Classifies normal driving, braking, rough road, or possible collision." },
              { step: "03", title: "10 s Countdown", body: "User taps \"I'm Safe\" to cancel or \"Request Help\" to escalate immediately." },
              { step: "04", title: "OSRM Routing", body: "Coordinator reviews ranked ambulance & hospital estimates and confirms." },
              { step: "05", title: "Hospital Ack", body: "Trauma staff acknowledge incoming ETA and declare readiness status." },
            ].map((s) => (
              <div key={s.step} className="rounded-xl border border-[#D2D2D7] bg-[#F5F5F7] p-4">
                <span className="text-xs font-semibold text-[#0071E3]">STEP {s.step}</span>
                <h3 className="mt-1.5 text-sm font-semibold">{s.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. AI Accident Detection & 5. Coordination */}
      <section id="ai-detection" className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="flex items-center gap-2 text-[#0071E3]">
              <Cpu className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">AI Crash Detection</span>
            </div>
            <h3 className="mt-3 text-lg font-semibold">Reproducible Multi-Class Inference with Physical Gates</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Our pipeline compares Random Forest, XGBoost, and Neural baselines with group-aware splitting (`GroupShuffleSplit`) to prevent sliding-window leakage, separating potholes and sudden braking from severe multi-axis impacts (`&gt;= 24 m/s²`).
            </p>
            <p className="mt-3 text-xs font-medium text-[#B7791F]">
              Limitation: Current models are trained and evaluated on controlled synthetic datasets; confidence scores are probability estimates, not proof of a crash.
            </p>
          </Card>

          <Card>
            <div className="flex items-center gap-2 text-[#0071E3]">
              <MapPin className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Emergency Coordination</span>
            </div>
            <h3 className="mt-3 text-lg font-semibold">Persist-Before-Broadcast Realtime &amp; Auditability</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6E6E73]">
              Every SOS event uses an `Idempotency-Key` so offline retries never duplicate incidents. Database records and timeline events are persisted before WebSocket broadcast to coordinators, ambulances, and hospitals.
            </p>
            <p className="mt-3 text-xs text-[#6E6E73]">
              Recommendations are always separated from confirmed dispatches to keep human coordinators in control.
            </p>
          </Card>
        </div>
      </section>

      {/* 6. Ambulance Tracking & 7. Hospital Readiness */}
      <section className="border-y border-[#D2D2D7] bg-[#FFFFFF]">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 md:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-[#D2D2D7]">
            <Image
              src="https://upload.wikimedia.org/wikipedia/commons/f/f4/EMTs_loading_a_patient.jpg"
              alt="EMTs loading a patient into an ambulance"
              width={1200}
              height={800}
              className="h-64 w-full object-cover"
            />
            <div className="p-5">
              <h3 className="text-base font-semibold">Ambulance Routing &amp; Tracking</h3>
              <p className="mt-1.5 text-sm text-[#6E6E73]">
                Integrates OSRM driving routes and geometry when available, with an explicitly labelled straight-line fallback when offline. Never invents traffic conditions.
              </p>
              <p className="mt-2 text-xs text-[#6E6E73]">Photo: Coolcaesar, Wikimedia Commons (CC BY-SA 3.0)</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-[#D2D2D7]">
            <Image
              src="https://upload.wikimedia.org/wikipedia/commons/1/1c/Ambulance_Interior_Details.jpg"
              alt="Interior medical equipment inside a Mobile Intensive Care Unit ambulance"
              width={1200}
              height={800}
              className="h-64 w-full object-cover"
            />
            <div className="p-5">
              <h3 className="text-base font-semibold">Hospital Readiness Transparency</h3>
              <p className="mt-1.5 text-sm text-[#6E6E73]">
                Tracks declared trauma capabilities, ER/ICU counts, and update timestamps. Displays &ldquo;Unknown / Not connected&rdquo; whenever a facility lacks fresh verified data.
              </p>
              <p className="mt-2 text-xs text-[#6E6E73]">Photo: Ernstl, Wikimedia Commons (CC BY-SA 2.5)</p>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Mobile App Preview & 9. Safety and Privacy */}
      <section id="safety" className="mx-auto max-w-6xl px-6 py-16">
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <div className="flex items-center gap-2 text-[#0071E3]">
              <Activity className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Mobile Citizen Companion</span>
            </div>
            <h3 className="mt-3 text-lg font-semibold">22 Integrated Screens · iOS-First &amp; Android</h3>
            <p className="mt-2 text-sm text-[#6E6E73]">
              Includes live sensor diagnostics, reviewed IFRC/WHO first-aid reference guidance, emergency contact management, offline SOS queueing, and a built-in Demo Mode motorcycle incident simulation.
            </p>
          </Card>

          <Card>
            <div className="flex items-center gap-2 text-[#248A3D]">
              <Lock className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">Safety, Security &amp; Privacy</span>
            </div>
            <h3 className="mt-3 text-lg font-semibold">Server-Side RBAC, RLS &amp; Demo Isolation</h3>
            <p className="mt-2 text-sm text-[#6E6E73]">
              Five distinct roles enforced at both FastAPI and PostgreSQL Row Level Security layers. Demo Mode visibly labels all simulated records and suppresses external SMS/call triggers.
            </p>
            <div className="mt-4 flex items-center gap-2 text-xs text-[#6E6E73]">
              <ShieldCheck className="h-4 w-4 text-[#248A3D]" />
              <span>Service-role keys never exposed to web or mobile clients.</span>
            </div>
          </Card>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-[#D2D2D7] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 px-6 py-8 text-xs text-[#6E6E73] sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold text-[#1D1D1F]">RescueNet AI</p>
            <p>Road Safety Innovation Challenge &amp; Hackathon 2027 · Theme 3 Prototype</p>
          </div>
          <div className="flex flex-wrap gap-4">
            <Link href="/login" className="hover:text-[#1D1D1F]">Operations Login</Link>
            <a href="#ai-detection" className="hover:text-[#1D1D1F]">Model Limitations</a>
            <a href="#safety" className="hover:text-[#1D1D1F]">Privacy &amp; Safety</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
