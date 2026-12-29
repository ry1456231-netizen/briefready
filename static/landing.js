import React, { useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import htm from "htm";
import {
  motion,
  AnimatePresence,
  MotionConfig,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";

const html = htm.bind(React.createElement);

const EASE = [0.22, 1, 0.36, 1];
const VIEWPORT = { once: true, amount: 0.2 };

// Accurate content from the BriefReady Round 1 Pitch Deck
const SHOWCASE_DATA = {
  Confirmed: {
    highlight: "website",
    items: [
      {
        title: "Website build requested",
        detail: "Explicit deliverable stated in the message.",
        quote: "“Build a modern website”",
      },
    ],
  },
  Unclear: {
    highlight: "modern",
    items: [
      {
        title: "Vague style: “modern”",
        detail: "Ask: Share 2–3 example websites whose style you like.",
        quote: "“modern”",
      },
      {
        title: "No real deadline: “quickly”",
        detail: "Ask: What exact calendar date do you need this live?",
        quote: "“quickly”",
      },
    ],
  },
  Missing: {
    highlight: null,
    items: [
      {
        title: "Page count & required features",
        detail: "Marked strictly as To be confirmed.",
        quote: null,
      },
      {
        title: "Content owner, budget & done criteria",
        detail: "Added to your prioritised client question list.",
        quote: null,
      },
    ],
  },
};

const PROBLEMS = [
  {
    accent: "card-accent-unclear",
    title: "Hidden Misalignment",
    body: "When builders silently assume pages, features, deadlines, or what “done” means, the client and builder end up expecting different outcomes.",
  },
  {
    accent: "card-accent-missing",
    title: "Scope Creep & Rework",
    body: "Unclarified wording like “modern,” “simple,” or “ASAP” leads to avoidable revisions, missed expectations, and disputed deliverables.",
  },
  {
    accent: "card-accent-confirmed",
    title: "Silent Invention Risk",
    body: "Standard drafting tools often fill blanks automatically—presenting guesses as confirmed facts instead of surfacing decisions still needed.",
  },
];

const THREE_STATES = [
  {
    badge: "badge-confirmed",
    label: "Confirmed",
    meaning: "Explicitly stated in the original request (deliverables, features, constraints, dates, or roles).",
    treatment: "Included in the draft brief and checklist with its exact quoted phrase.",
  },
  {
    badge: "badge-unclear",
    label: "Unclear",
    meaning: "Vague wording present in the request (e.g., “modern,” “simple,” “ASAP,” “quickly”).",
    treatment: "Flagged alongside the quoted phrase and linked to a clarifying question.",
  },
  {
    badge: "badge-missing",
    label: "Missing",
    meaning: "Important project decisions not mentioned (pages, content owner, deadline, done criteria).",
    treatment: "Marked strictly as To be confirmed and added to the prioritised question list.",
  },
];

const USERS = [
  {
    title: "Freelancers",
    sub: "Developers, Designers, Writers",
    setting: "Solo practice communicating via email or chat.",
    pain: "Informal one-line requests without page counts, content owners, or deadlines.",
    need: "Fast way to turn a pasted message into a clear brief and follow-up questions.",
  },
  {
    title: "Small Teams & Agencies",
    sub: "Project Leads, Account Managers",
    setting: "Small studios managing multiple enquiries at once.",
    pain: "Risk quoting or starting builds before scope and client duties are confirmed.",
    need: "Traceable items labeled Confirmed, Unclear, or Missing with quoted evidence.",
  },
  {
    title: "Clients / Requesters",
    sub: "Indirect Beneficiaries",
    setting: "Non-technical business owners sending quick messages.",
    pain: "Unsure which technical or content decisions are missing until late in the build.",
    need: "A short, prioritised list of plain-language questions they can answer quickly.",
  },
];

const WORKFLOW = [
  {
    num: "01",
    title: "Paste Request",
    body: "Paste a single chat or email message. Original wording stays preserved side-by-side.",
  },
  {
    num: "02",
    title: "Structured Review",
    body: "Extracts explicit deliverables, features, constraints, dates, and roles with no external integrations.",
  },
  {
    num: "03",
    title: "Classify & Quote",
    body: "Tags each item Confirmed, Unclear, or Missing and verifies every quote verbatim.",
  },
  {
    num: "04",
    title: "Edit Draft Brief",
    body: "Refine the brief and checklist inline. Unresolved fields stay strictly To be confirmed.",
  },
  {
    num: "05",
    title: "Copy & Send",
    body: "Copy the brief, checklist, or prioritised questions cleanly back into email or chat.",
  },
];

const ROUNDS = [
  {
    badge: "Round 1 · Done",
    live: false,
    title: "The Plan",
    sub: "Discovery & Architecture",
    items: [
      "Analyse the problem and define our solution",
      "Finalise features, workflow, and tech stack",
      "Divide responsibilities and plan development",
    ],
  },
  {
    badge: "Round 2 · Live Now",
    live: true,
    title: "The Build",
    sub: "Working MVP & Demo",
    items: [
      "HTML/CSS/JS frontend & Python Flask backend",
      "Server-side AI API integration (Gemini / GPT-4o mini)",
      "Verbatim quote-verification guardrail & copy flow",
    ],
  },
  {
    badge: "Round 3 · Next",
    live: false,
    title: "The Finish",
    sub: "Polish & Reliability",
    items: [
      "Improve analysis accuracy & source traceability",
      "Refine editing, copying, and demo test cases",
      "Test, fix bugs, and deploy live website",
    ],
  },
];

const FUTURE = [
  {
    horizon: "Short-Term",
    title: "PDF & Markdown Export",
    body: "Downloadable client-ready brief documents alongside one-click copy.",
  },
  {
    horizon: "Short-Term",
    title: "Domain Brief Templates",
    body: "Tailored checklists for web design, mobile apps, content, and marketing.",
  },
  {
    horizon: "Medium-Term",
    title: "Client Reply Re-Import",
    body: "Paste answers back to upgrade To be confirmed items to Confirmed with quotes.",
  },
  {
    horizon: "Long-Term",
    title: "Multi-Language & Integrations",
    body: "Regional languages plus optional email/Slack forwarding with human review.",
  },
];

const TEAM = [
  {
    initials: "PL",
    name: "Palak Lakha",
    role: "Project Lead & Frontend",
    desc: "Project roadmap, feature specifications, responsive UI, input & results interface, copy actions, and final review.",
  },
  {
    initials: "AS",
    name: "Anushree Singh",
    role: "Research & Sample Testing",
    desc: "Problem & user research, MVP scoping, content & output structuring, and responsible-design framing.",
  },
  {
    initials: "RP",
    name: "Raghav Patidar",
    role: "Backend Developer",
    desc: "Core backend programming, rapid debugging & scope control, third-party & AI API integrations.",
  },
  {
    initials: "MS",
    name: "Madhav Sharma",
    role: "Presentation & Pitch",
    desc: "Coordinating slide content, deck review, and presenting the problem, solution, innovation, and feasibility.",
  },
];

const TECH_STACK = [
  "HTML / CSS / JS",
  "Python + Flask",
  "Gemini & GPT-4o mini",
  "Framer Motion",
  "Verbatim Quote Guardrail",
  "GitHub",
];

function BrandMark() {
  return html`
    <span className="brand-mark" aria-hidden="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path d="M5 7h14M5 12h10M5 17h6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="17.5" cy="17" r="2.6" fill="#10B981" />
      </svg>
    </span>
  `;
}

function HeroShowcase() {
  const [active, setActive] = useState("Unclear");
  const current = SHOWCASE_DATA[active];

  return html`
    <${motion.div}
      className="showcase-card"
      initial=${{ opacity: 0, y: 28, scale: 0.97 }}
      animate=${{ opacity: 1, y: 0, scale: 1 }}
      transition=${{ duration: 0.65, delay: 0.18, ease: EASE }}
    >
      <div className="showcase-top">
        <span>Interactive preview</span>
        <span className="verified-mini">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none">
            <path d="m5 12 4.5 4.5L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          3/3 quotes verified
        </span>
      </div>

      <div className="showcase-message">
        <div className="showcase-label">Pasted client message</div>
        <p className="showcase-quote">
          “Build a${" "}
          <${motion.span}
            className=${`hl hl-unclear ${active === "Unclear" ? "is-focused" : ""}`}
            onClick=${() => setActive("Unclear")}
            whileHover=${{ scale: 1.04 }}
          >
            modern
          <//>${" "}
          <${motion.span}
            className=${`hl hl-confirmed ${active === "Confirmed" ? "is-focused" : ""}`}
            onClick=${() => setActive("Confirmed")}
            whileHover=${{ scale: 1.04 }}
          >
            website
          <//>${" "}
          <${motion.span}
            className=${`hl hl-unclear ${active === "Unclear" ? "is-focused" : ""}`}
            onClick=${() => setActive("Unclear")}
            whileHover=${{ scale: 1.04 }}
          >
            quickly
          <//>”
        </p>
      </div>

      <div className="showcase-tabs" role="tablist" aria-label="Example labels">
        ${["Confirmed", "Unclear", "Missing"].map(
          (tab) => html`
            <button
              key=${tab}
              type="button"
              role="tab"
              aria-selected=${active === tab}
              className=${`showcase-tab ${active === tab ? "is-active" : ""}`}
              onClick=${() => setActive(tab)}
            >
              ${active === tab &&
              html`
                <${motion.span}
                  layoutId="showcase-pill"
                  className="showcase-pill-bg"
                  transition=${{ type: "spring", stiffness: 420, damping: 32 }}
                />
              `}
              ${tab}
            </button>
          `
        )}
      </div>

      <div className="showcase-body">
        <${AnimatePresence} mode="wait">
          <${motion.div}
            key=${active}
            initial=${{ opacity: 0, y: 8 }}
            animate=${{ opacity: 1, y: 0 }}
            exit=${{ opacity: 0, y: -8 }}
            transition=${{ duration: 0.2, ease: EASE }}
          >
            ${current.items.map(
              (item) => html`
                <div className="showcase-item" key=${item.title}>
                  <strong>${item.title}</strong>
                  <span>${item.detail}</span>
                </div>
              `
            )}
          <//>
        <//>
      </div>
    <//>
  `;
}

function WorkflowSection() {
  const sectionRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start 75%", "end 55%"],
  });
  const lineScale = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });

  return html`
    <section id="workflow" className="section section-alt" ref=${sectionRef}>
      <div className="wrap">
        <${motion.div}
          className="section-head"
          initial=${{ opacity: 0, y: 20 }}
          whileInView=${{ opacity: 1, y: 0 }}
          viewport=${VIEWPORT}
          transition=${{ duration: 0.5, ease: EASE }}
        >
          <span className="kicker">How It Works</span>
          <h2>From raw message to ready-to-send questions in five steps.</h2>
          <p>No Slack, Gmail, or account integrations required. Paste once, verify every item, edit inline, and copy.</p>
        <//>

        <div className="workflow-wrap">
          <div className="workflow-track" aria-hidden="true">
            <${motion.div} className="workflow-fill" style=${{ scaleX: lineScale }} />
          </div>

          <div className="workflow-grid">
            ${WORKFLOW.map(
              (step, idx) => html`
                <${motion.div}
                  key=${step.num}
                  className="wf-card"
                  initial=${{ opacity: 0, y: 22 }}
                  whileInView=${{ opacity: 1, y: 0 }}
                  viewport=${VIEWPORT}
                  transition=${{ duration: 0.45, delay: idx * 0.06, ease: EASE }}
                  whileHover=${{ y: -4 }}
                >
                  <div className="wf-step-num">${step.num}</div>
                  <h3>${step.title}</h3>
                  <p>${step.body}</p>
                <//>
              `
            )}
          </div>
        </div>
      </div>
    </section>
  `;
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { scrollYProgress } = useScroll();
  const topProgress = useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });
  const engine = window.__BRIEFREADY_ENGINE__ || { ai_configured: false, model: "gemini-3.5-flash-lite" };
  const closeMenu = () => setMenuOpen(false);

  return html`
    <${MotionConfig} reducedMotion="user">
      <${motion.div} className="scroll-progress" style=${{ scaleX: topProgress }} aria-hidden="true" />

      <!-- Navbar -->
      <header className="nav">
        <div className="nav-inner">
          <a href="/" className="brand">
            <${BrandMark} />
            <span>BriefReady</span>
          </a>

          <nav className="nav-links" aria-label="Sections">
            <a href="#problem">Problem</a>
            <a href="#solution">Solution</a>
            <a href="#workflow">Workflow</a>
            <a href="#roadmap">Roadmap</a>
            <a href="#team">Team</a>
          </nav>

          <div className="nav-actions">
            <${motion.a}
              href="/demo"
              className="btn btn-primary btn-sm"
              whileHover=${{ scale: 1.03 }}
              whileTap=${{ scale: 0.97 }}
            >
              Try Now →
            <//>
            <button
              type="button"
              className="mobile-menu-btn"
              aria-label=${menuOpen ? "Close menu" : "Open menu"}
              aria-expanded=${menuOpen}
              onClick=${() => setMenuOpen((v) => !v)}
            >
              ${menuOpen
                ? html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>`
                : html`<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>`}
            </button>
          </div>
        </div>

        <${AnimatePresence}>
          ${menuOpen &&
          html`
            <${motion.nav}
              className="mobile-drawer"
              aria-label="Mobile navigation"
              initial=${{ height: 0, opacity: 0 }}
              animate=${{ height: "auto", opacity: 1 }}
              exit=${{ height: 0, opacity: 0 }}
              transition=${{ duration: 0.22, ease: EASE }}
            >
              <div className="mobile-drawer-inner">
                <a className="mobile-link" href="#problem" onClick=${closeMenu}>Problem</a>
                <a className="mobile-link" href="#solution" onClick=${closeMenu}>Solution</a>
                <a className="mobile-link" href="#workflow" onClick=${closeMenu}>Workflow</a>
                <a className="mobile-link" href="#roadmap" onClick=${closeMenu}>Roadmap</a>
                <a className="mobile-link" href="#team" onClick=${closeMenu}>Team</a>
                <a className="btn btn-primary" href="/demo" onClick=${closeMenu}>Try Now →</a>
              </div>
            <//>
          `}
        <//>
      </header>

      <main>
        <!-- Hero -->
        <section className="hero">
          <div className="wrap hero-grid">
            <div>
              <${motion.div}
                className="hero-meta"
                initial=${{ opacity: 0, y: 12 }}
                animate=${{ opacity: 1, y: 0 }}
                transition=${{ duration: 0.45, ease: EASE }}
              >
                <span className="live-dot" aria-hidden="true" />
                <span>Code of Duty Hackathon · Team BYTEFORCE</span>
              <//>

              <${motion.h1}
                initial=${{ opacity: 0, y: 18 }}
                animate=${{ opacity: 1, y: 0 }}
                transition=${{ duration: 0.55, delay: 0.06, ease: EASE }}
              >
                Turn vague client messages into verified project briefs.
              <//>

              <${motion.p}
                className="hero-lead"
                initial=${{ opacity: 0, y: 16 }}
                animate=${{ opacity: 1, y: 0 }}
                transition=${{ duration: 0.55, delay: 0.14, ease: EASE }}
              >
                Paste one chat or email request. BriefReady separates what is
                confirmed, unclear, and missing—always quoting the exact original
                message and never inventing assumptions.
              <//>

              <${motion.div}
                className="hero-cta"
                initial=${{ opacity: 0, y: 14 }}
                animate=${{ opacity: 1, y: 0 }}
                transition=${{ duration: 0.5, delay: 0.22, ease: EASE }}
              >
                <${motion.a}
                  href="/demo"
                  className="btn btn-primary btn-lg"
                  whileHover=${{ y: -2, scale: 1.02 }}
                  whileTap=${{ scale: 0.98 }}
                >
                  Try Now →
                <//>
                <${motion.a}
                  href="#workflow"
                  className="btn btn-secondary btn-lg"
                  whileHover=${{ y: -2 }}
                  whileTap=${{ scale: 0.98 }}
                >
                  See how it works
                <//>
              <//>

              <${motion.div}
                className="hero-footnote"
                initial=${{ opacity: 0 }}
                animate=${{ opacity: 1 }}
                transition=${{ duration: 0.5, delay: 0.34 }}
              >
                <span>
                  ${engine.ai_configured ? `Live AI ready (${engine.model})` : "Instant demo mode ready"}
                </span>
                <span>·</span>
                <span>No sign-up required</span>
                <span>·</span>
                <span>No stored client data</span>
              <//>
            </div>

            <${HeroShowcase} />
          </div>
        </section>

        <!-- Problem -->
        <section id="problem" className="section section-alt">
          <div className="wrap">
            <${motion.div}
              className="section-head"
              initial=${{ opacity: 0, y: 20 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.5, ease: EASE }}
            >
              <span className="kicker">The Problem</span>
              <h2>Why guessing from vague requests fails.</h2>
              <p>Most projects start with informal messages that leave crucial decisions unspoken.</p>
            <//>

            <${motion.div}
              className="quote-callout"
              initial=${{ opacity: 0, x: -16 }}
              whileInView=${{ opacity: 1, x: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.45, ease: EASE }}
            >
              <em>“Build a modern website quickly”</em> — does not specify how many pages are
              needed, what the site must do, who will provide the content, or what “quickly” means.
            <//>

            <div className="grid-3">
              ${PROBLEMS.map(
                (p, idx) => html`
                  <${motion.article}
                    key=${p.title}
                    className=${`card ${p.accent}`}
                    initial=${{ opacity: 0, y: 20 }}
                    whileInView=${{ opacity: 1, y: 0 }}
                    viewport=${VIEWPORT}
                    transition=${{ duration: 0.45, delay: idx * 0.08, ease: EASE }}
                    whileHover=${{ y: -4 }}
                  >
                    <h3>${p.title}</h3>
                    <p>${p.body}</p>
                  <//>
                `
              )}
            </div>
          </div>
        </section>

        <!-- Proposed Solution: Three-State Clarity -->
        <section id="solution" className="section">
          <div className="wrap">
            <${motion.div}
              className="section-head"
              initial=${{ opacity: 0, y: 20 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.5, ease: EASE }}
            >
              <span className="kicker">Our Solution</span>
              <h2>Evidence first, zero silent assumptions.</h2>
              <p>
                Every item in a BriefReady review is separated into one of three clear states so
                teams never confuse a guess with a client agreement.
              </p>
            <//>

            <${motion.div}
              className="states-table"
              initial=${{ opacity: 0, y: 20 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.5, ease: EASE }}
            >
              <div className="states-row is-head">
                <div>Label</div>
                <div>Meaning</div>
                <div>Treatment in draft brief</div>
              </div>
              ${THREE_STATES.map(
                (s) => html`
                  <div className="states-row" key=${s.label}>
                    <div>
                      <span className=${`badge ${s.badge}`}>${s.label}</span>
                    </div>
                    <p>${s.meaning}</p>
                    <p>${s.treatment}</p>
                  </div>
                `
              )}
            <//>

            <${motion.div}
              className="guardrail-strip"
              initial=${{ opacity: 0, y: 12 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.45, delay: 0.1, ease: EASE }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 3 4 6v6c0 5 3.4 8.5 8 9 4.6-.5 8-4 8-9V6l-8-3Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>
                <strong>No-Fabrication Guardrail:</strong> Our Python backend checks every quoted
                phrase verbatim against the pasted message. Any unverified quote is automatically
                downgraded to <em>Missing</em> before it reaches your screen.
              </span>
            <//>

            <!-- Who It Helps -->
            <div style=${{ marginTop: "56px" }}>
              <${motion.div}
                className="section-head"
                initial=${{ opacity: 0, y: 18 }}
                whileInView=${{ opacity: 1, y: 0 }}
                viewport=${VIEWPORT}
                transition=${{ duration: 0.45, ease: EASE }}
              >
                <span className="kicker">Who It Helps</span>
                <h2>Built for anyone scoping informal client requests.</h2>
              <//>

              <div className="grid-3">
                ${USERS.map(
                  (u, idx) => html`
                    <${motion.article}
                      key=${u.title}
                      className="card"
                      initial=${{ opacity: 0, y: 20 }}
                      whileInView=${{ opacity: 1, y: 0 }}
                      viewport=${VIEWPORT}
                      transition=${{ duration: 0.45, delay: idx * 0.08, ease: EASE }}
                      whileHover=${{ y: -4 }}
                    >
                      <h3>${u.title}</h3>
                      <p style=${{ fontSize: "12.5px", color: "var(--ink-muted)", marginBottom: "8px" }}>${u.sub}</p>
                      <ul className="card-detail-list">
                        <li><span className="mini-label">Setting</span><span>${u.setting}</span></li>
                        <li><span className="mini-label">Pain</span><span>${u.pain}</span></li>
                        <li><span className="mini-label">Outcome</span><span>${u.need}</span></li>
                      </ul>
                    <//>
                  `
                )}
              </div>
            </div>
          </div>
        </section>

        <!-- Scroll-linked 5-Step Workflow -->
        <${WorkflowSection} />

        <!-- Roadmap, Tech Stack & Future Scope -->
        <section id="roadmap" className="section">
          <div className="wrap">
            <${motion.div}
              className="section-head"
              initial=${{ opacity: 0, y: 20 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.5, ease: EASE }}
            >
              <span className="kicker">Development Plan</span>
              <h2>Three rounds from idea to reliable product.</h2>
              <p>Round 2 is live right now—test the complete workflow with your own client messages.</p>
            <//>

            <div className="grid-3">
              ${ROUNDS.map(
                (r, idx) => html`
                  <${motion.article}
                    key=${r.title}
                    className="card"
                    initial=${{ opacity: 0, y: 20 }}
                    whileInView=${{ opacity: 1, y: 0 }}
                    viewport=${VIEWPORT}
                    transition=${{ duration: 0.45, delay: idx * 0.08, ease: EASE }}
                    whileHover=${{ y: -4 }}
                  >
                    <span className=${`round-badge ${r.live ? "is-live" : ""}`}>${r.badge}</span>
                    <h3>${r.title}</h3>
                    <p>${r.sub}</p>
                    <ul className="round-list">
                      ${r.items.map((it) => html`<li key=${it}>${it}</li>`)}
                    </ul>
                  <//>
                `
              )}
            </div>

            <${motion.div}
              className="stack-row"
              initial=${{ opacity: 0, y: 16 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.45, ease: EASE }}
            >
              <span className="stack-title">Technology Stack</span>
              <div className="stack-pills">
                ${TECH_STACK.map((t) => html`<span className="stack-pill" key=${t}>${t}</span>`)}
              </div>
            <//>

            <div className="future-grid">
              ${FUTURE.map(
                (f, idx) => html`
                  <${motion.div}
                    key=${f.title}
                    className="future-item"
                    initial=${{ opacity: 0, y: 14 }}
                    whileInView=${{ opacity: 1, y: 0 }}
                    viewport=${VIEWPORT}
                    transition=${{ duration: 0.4, delay: idx * 0.06, ease: EASE }}
                  >
                    <div className="future-horizon">${f.horizon}</div>
                    <h4>${f.title}</h4>
                    <p>${f.body}</p>
                  <//>
                `
              )}
            </div>
          </div>
        </section>

        <!-- Team -->
        <section id="team" className="section section-alt">
          <div className="wrap">
            <${motion.div}
              className="section-head"
              initial=${{ opacity: 0, y: 20 }}
              whileInView=${{ opacity: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.5, ease: EASE }}
            >
              <span className="kicker">Team BYTEFORCE</span>
              <h2>The people behind BriefReady.</h2>
              <p>Indore Institute of Science and Technology · Code of Duty Hackathon.</p>
            <//>

            <div className="grid-4">
              ${TEAM.map(
                (m, idx) => html`
                  <${motion.article}
                    key=${m.name}
                    className="card"
                    initial=${{ opacity: 0, y: 20 }}
                    whileInView=${{ opacity: 1, y: 0 }}
                    viewport=${VIEWPORT}
                    transition=${{ duration: 0.45, delay: idx * 0.07, ease: EASE }}
                    whileHover=${{ y: -4 }}
                  >
                    <div className="avatar">${m.initials}</div>
                    <h3>${m.name}</h3>
                    <div className="team-role">${m.role}</div>
                    <p>${m.desc}</p>
                  <//>
                `
              )}
            </div>
          </div>
        </section>

        <!-- Bottom CTA -->
        <section className="section">
          <div className="wrap">
            <${motion.div}
              className="cta-box"
              initial=${{ opacity: 0, scale: 0.97, y: 20 }}
              whileInView=${{ opacity: 1, scale: 1, y: 0 }}
              viewport=${VIEWPORT}
              transition=${{ duration: 0.55, ease: EASE }}
            >
              <h2>See BriefReady on a real request.</h2>
              <p>
                Paste a vague email or chat message—or pick one of our sample enquiries—and get a
                verified brief, checklist, and client follow-up list in seconds.
              </p>
              <${motion.a}
                href="/demo"
                className="btn btn-invert btn-lg"
                whileHover=${{ scale: 1.04, y: -2 }}
                whileTap=${{ scale: 0.97 }}
              >
                Try Now →
              <//>
            <//>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>BriefReady · Team BYTEFORCE · Code of Duty Hackathon</span>
          <a href="/demo">Launch Demo →</a>
        </div>
      </footer>
    <//>
  `;
}

createRoot(document.getElementById("root")).render(html`<${App} />`);
