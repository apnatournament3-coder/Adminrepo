import { Link, Navigate } from 'react-router-dom'
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Bolt,
  CalendarClock,
  Gamepad2,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Logo } from '../components/ui'
import { formatINR } from '../lib/utils'

const games = [
  { name: 'Free Fire', label: 'Battle Royale · Clash Squad' },
  { name: 'BGMI', label: 'Squad · TDM · Arena' },
  { name: 'Ludo', label: 'Classic · Quick · Team' },
  { name: 'Carrom', label: 'Classic · Freestyle' },
  { name: 'COD Mobile', label: 'Multiplayer · BR' },
  { name: 'Valorant', label: 'Competitive · Spike Rush' },
]

export function Landing() {
  const { session, loading } = useAuth()
  if (!loading && session) return <Navigate to="/app" replace />

  return (
    <div className="landing">
      <div className="landing-ambient" />
      <header className="landing-nav">
        <Logo size={38} wordmark />
        <nav>
          <a href="#how">How it works</a>
          <a href="#split">Prize split</a>
          <a href="#trust">Security</a>
        </nav>
        <div className="landing-nav-actions">
          <Link to="/login" className="btn btn-ghost btn-sm">Log in</Link>
          <Link to="/register" className="btn btn-primary btn-sm">Create account</Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <Sparkles size={15} /> India&apos;s fair-play tournament arena
            </span>
            <h1>
              Play. Compete.
              <br />
              <span>Get paid.</span>
            </h1>
            <p>
              Join daily Free Fire, BGMI, Ludo and Carrom tournaments. Transparent prize splits,
              verified winners, room details on time and a wallet where every rupee is accounted for.
            </p>
            <div className="hero-cta">
              <Link to="/register" className="btn btn-primary btn-lg">
                Start playing <ArrowRight size={18} />
              </Link>
              <Link to="/login" className="btn btn-outline btn-lg">
                I have an account
              </Link>
            </div>
            <div className="hero-points">
              <span><ShieldCheck size={15} /> Scam-checker verified</span>
              <span><Bolt size={15} /> Auto refunds in 1 hour</span>
              <span><LockKeyhole size={15} /> Manual UTR checks</span>
            </div>
          </div>

          <div className="hero-visual" aria-hidden>
            <div className="phone">
              <div className="phone-notch" />
              <div className="phone-top">
                <span className="mini-logo">AT</span>
                <span className="phone-balance">₹1,250</span>
              </div>
              <div className="mini-card">
                <div className="mini-banner">
                  <span>FREE FIRE</span>
                  <b>Friday Night Clash</b>
                  <small>Squad · Clash Squad</small>
                </div>
                <div className="mini-body">
                  <div className="mini-slots">
                    <span>30 / 50 slots</span>
                    <div><i style={{ width: '60%' }} /></div>
                  </div>
                  <div className="mini-row">
                    <div><small>Entry</small><b>₹10</b></div>
                    <div><small>Winner</small><b className="green">{formatINR(200)}</b></div>
                    <span className="mini-join">Join</span>
                  </div>
                </div>
              </div>
              <div className="mini-wallet">
                <span><Wallet size={15} /> Wallet</span>
                <b>₹1,250</b>
              </div>
              <div className="mini-note">
                <ShieldCheck size={14} />
                Room ID unlocks 5 min before start
              </div>
            </div>
            <div className="float-card float-a">
              <Trophy size={18} />
              <div>
                <b>Winner paid</b>
                <span>after checker approval</span>
              </div>
            </div>
            <div className="float-card float-b">
              <BadgeCheck size={18} />
              <div>
                <b>40 / 20 / 20 / 20</b>
                <span>winner · organiser · checker · admin</span>
              </div>
            </div>
          </div>
        </section>

        <section className="game-strip">
          {games.map((g) => (
            <div className="game-pill" key={g.name}>
              <span>{g.name.slice(0, 2).toUpperCase()}</span>
              <div>
                <b>{g.name}</b>
                <small>{g.label}</small>
              </div>
            </div>
          ))}
        </section>

        <section id="split" className="section split-section">
          <div className="section-head">
            <span className="eyebrow">Transparent maths</span>
            <h2>Every rupee has a destination.</h2>
            <p>
              The pool is the entry fee multiplied by the players who actually joined. Filled 40 of 50
              slots? The same percentages apply to ₹400 — no hidden cuts.
            </p>
          </div>
          <div className="split-grid">
            <div className="split-bars">
              {[
                { label: 'Winner', pct: 40, tone: 'green' },
                { label: 'Organiser', pct: 20, tone: 'orange' },
                { label: 'Scam checker', pct: 20, tone: 'blue' },
                { label: 'Platform / admin', pct: 20, tone: 'purple' },
              ].map((row) => (
                <div className="split-row" key={row.label}>
                  <div>
                    <span>{row.label}</span>
                    <b>{row.pct}%</b>
                  </div>
                  <div className={`split-track ${row.tone}`}>
                    <i style={{ width: `${row.pct}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="split-example">
              <span className="eyebrow">Example · ₹10 × 50 slots</span>
              <div className="example-total">
                <small>Collected pool</small>
                <b>{formatINR(500)}</b>
              </div>
              <div className="example-rows">
                <div><span>Winner takes</span><b>{formatINR(200)}</b></div>
                <div><span>Organiser</span><b>{formatINR(100)}</b></div>
                <div><span>Scam checker</span><b>{formatINR(100)}</b></div>
                <div><span>Admin / platform</span><b>{formatINR(100)}</b></div>
              </div>
              <div className="example-note">
                Only 40 slots filled? Pool is ₹400 and split as ₹160 / ₹80 / ₹80 / ₹80 automatically.
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="section">
          <div className="section-head">
            <span className="eyebrow">From signup to payout</span>
            <h2>Simple for players. Strict on cheaters.</h2>
          </div>
          <div className="steps">
            {[
              { n: '01', icon: Users, title: 'Create one account', text: 'Unique username, mobile and email. Username, phone or email all work at login.' },
              { n: '02', icon: Wallet, title: 'Add money with UTR', text: 'Pay to the admin UPI, submit the UTR + screenshot. Admin verifies before your wallet is credited.' },
              { n: '03', icon: Trophy, title: 'Join & get a slot', text: 'Entry fee is deducted instantly and a random slot is assigned. Free tournaments show FREE.' },
              { n: '04', icon: CalendarClock, title: 'Get room details', text: 'Room ID and password unlock 5 minutes before start. Be there on time — late means you miss out.' },
              { n: '05', icon: ShieldCheck, title: 'Proof is checked', text: 'Organiser submits the winner screenshot + full recording. An independent checker verifies it.' },
              { n: '06', icon: Banknote, title: 'Withdraw to UPI', text: 'Request a payout with UPI ID, QR and phone. Admin pays manually after review.' },
            ].map((s) => (
              <div className="step" key={s.n}>
                <span className="step-n">{s.n}</span>
                <span className="step-icon"><s.icon size={20} /></span>
                <b>{s.title}</b>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="trust" className="section trust-section">
          <div className="trust-copy">
            <span className="eyebrow">Built against scams</span>
            <h2>Four eyes on every match.</h2>
            <p>
              Organisers cannot approve their own results. Checkers see the proof and payout split,
              while admins see every wallet movement, UTR, ban and adjustment in one audit trail.
            </p>
            <ul className="trust-list">
              <li><ShieldCheck size={17} /> Independent scam checker approval</li>
              <li><LockKeyhole size={17} /> Row-level security + server-side wallets</li>
              <li><Bolt size={17} /> Auto-cancel and full refund after 1 hour</li>
              <li><BadgeCheck size={17} /> 24-hour winner prize hold</li>
            </ul>
          </div>
          <div className="trust-cards">
            <div className="trust-card">
              <span className="trust-icon green"><Banknote size={19} /></span>
              <b>No fake balance</b>
              <p>Only the database can move money. The app never sends a balance it controls.</p>
            </div>
            <div className="trust-card">
              <span className="trust-icon orange"><Gamepad2 size={19} /></span>
              <b>Proof or refund</b>
              <p>No recording, no approval. The match auto-cancels and every entry fee returns.</p>
            </div>
            <div className="trust-card">
              <span className="trust-icon blue"><Users size={19} /></span>
              <b>Role gates</b>
              <p>Organiser, checker and admin tools are separate, toggle-gated workspaces.</p>
            </div>
            <div className="trust-card">
              <span className="trust-icon purple"><ShieldCheck size={19} /></span>
              <b>Wanted list</b>
              <p>Repeat fake UTRs or proof abuse lands on the admin watchlist with a ban trail.</p>
            </div>
          </div>
        </section>

        <section className="cta-band">
          <div>
            <span className="eyebrow">Your slot is waiting</span>
            <h2>Ready for your next clutch?</h2>
            <p>Create an account, add money and join a tournament in minutes.</p>
          </div>
          <Link to="/register" className="btn btn-primary btn-lg">
            Create free account <ArrowRight size={18} />
          </Link>
        </section>
      </main>

      <footer className="landing-foot">
        <Logo size={30} wordmark />
        <p>Skill-based tournaments · 18+ · Play fair, get paid.</p>
        <div>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/login">Log in</Link>
        </div>
      </footer>
    </div>
  )
}
