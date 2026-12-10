import { Bot, ClipboardList, FileSearch, Play, Target, Users, Video } from 'lucide-react'
import { ProductDemoShowcase } from '../components/marketing/ProductDemoShowcase.tsx'
import { TestimonialsMarquee } from '../components/marketing/TestimonialsMarquee.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Card } from '../components/ui/primitives.tsx'
import { useAuthModal } from '../state/authModal.tsx'
import { cn } from '../lib/cn.ts'

const steps = [
  { n: '1', title: 'Pick your skills', body: 'Tell us what you want to practice.' },
  { n: '2', title: 'Find an interviewer', body: 'Compare matching skills and times.' },
  { n: '3', title: 'Request a slot', body: 'Review the details before you confirm.' },
]

const features = [
  { icon: Video, title: 'Live human mock interviews', body: 'One-to-one video sessions with working professionals.', iconBg: 'bg-sky-50 text-sky-700', ring: 'ring-sky-100' },
  { icon: Users, title: 'Interviewer matching', body: 'Ranked fits with clear skill-overlap reasons.', iconBg: 'bg-mint-50 text-mint-600', ring: 'ring-emerald-100' },
  { icon: Target, title: 'Job-specific preparation', body: 'Align sessions with a posting or company.', iconBg: 'bg-blue-50 text-blue-700', ring: 'ring-blue-100' },
  { icon: FileSearch, title: 'Resume skill analysis', body: 'Skills extracted from what you actually wrote.', iconBg: 'bg-slate-100 text-slate-700', ring: 'ring-slate-200' },
  { icon: Bot, title: 'AI mock interviews', body: 'Timed practice with written feedback between live rounds.', iconBg: 'bg-indigo-50 text-indigo-700', ring: 'ring-indigo-100' },
  { icon: ClipboardList, title: 'Performance tracking', body: 'History, scores, and progress over time.', iconBg: 'bg-amber-50 text-amber-600', ring: 'ring-amber-100' },
]

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

export function PublicHomePage() {
  const { openAuth } = useAuthModal()

  return (
    <div className="public-surface text-[#1d1d1f]">
      <section id="home" className="public-hero scroll-mt-24 border-b border-black/[0.05]">
        <div className="mx-auto max-w-6xl px-4 pb-14 pt-12 sm:px-6 sm:pb-16 sm:pt-16 lg:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2563eb]">Live mock interviews</p>
              <h1 className="mt-4 max-w-xl text-4xl font-bold tracking-tight text-[#0f1c3f] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08]">
                Practice with a real interviewer.
              </h1>
              <p className="mt-5 max-w-lg text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
                Find someone who knows your role and skills. Pick a time that works and practice before the real thing.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button
                  size="lg"
                  className="bg-[#2563eb] shadow-md shadow-blue-600/25 hover:bg-[#1d4ed8] disabled:bg-slate-300"
                  style={{ backgroundImage: 'none' }}
                  onClick={() => openAuth('register')}
                >
                  Find an interviewer
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="border-slate-200 text-[#2563eb] hover:border-blue-200 hover:bg-blue-50"
                  onClick={() => scrollToId('demo')}
                >
                  Watch the demo
                </Button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => scrollToId('demo')}
              className="group relative aspect-[4/3] w-full overflow-hidden rounded-[1.5rem] bg-[#101c35] text-left shadow-[0_28px_60px_-28px_rgba(16,28,53,0.55)] transition hover:scale-[1.01] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              aria-label="Watch the JobRound demo"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,rgba(37,99,235,0.35),transparent_55%)]"
              />
              <div className="relative flex h-full flex-col justify-between p-6 sm:p-8">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">JobRound demo</p>
                <div className="flex flex-1 items-center justify-center">
                  <span className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#2563eb] text-white shadow-lg shadow-blue-600/40 transition group-hover:scale-105">
                    <Play className="h-7 w-7 fill-current" aria-hidden />
                  </span>
                </div>
                <p className="text-lg font-semibold text-white sm:text-xl">Watch the candidate walkthrough</p>
              </div>
            </button>
          </div>

          <div id="how-it-works" className="mt-12 grid scroll-mt-24 gap-4 sm:mt-14 sm:grid-cols-3 sm:gap-5">
            {steps.map((step) => (
              <div
                key={step.n}
                className="rounded-2xl border border-black/[0.04] bg-white px-6 py-7 shadow-[0_10px_30px_-18px_rgba(16,28,53,0.28)]"
              >
                <h2 className="text-lg font-semibold tracking-tight text-[#0f1c3f]">
                  {step.n}. {step.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="demo" className="scroll-mt-24 border-b border-black/[0.05] bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-[#2563eb]">Platform demo</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f1c3f]">See how JobRound.ai works</h2>
            <p className="mt-3 text-slate-600">
              Auto-playing walkthrough — live human booking first, then matching, AI practice, and feedback.
            </p>
          </div>
          <div className="mt-10">
            <ProductDemoShowcase />
          </div>
        </div>
      </section>

      <section id="features" className="public-section-sky scroll-mt-24 border-b border-black/[0.05] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="text-sm font-semibold text-sky-700">Features</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f1c3f]">Built for serious preparation</h2>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((item) => (
              <Card
                key={item.title}
                className={cn('p-5 ring-2 ring-inset transition hover:-translate-y-0.5 hover:shadow-lg', item.ring)}
              >
                <span className={cn('inline-flex h-11 w-11 items-center justify-center rounded-2xl', item.iconBg)}>
                  <item.icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold text-navy-950">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{item.body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section id="testimonials" className="public-section-mint scroll-mt-24 border-b border-black/[0.05] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-mint-600">By role</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f1c3f]">How different tracks use JobRound.ai</h2>
            <p className="mt-3 text-slate-600">
              Stories grouped by role — no individual names, just the kind of preparation each track needs.
            </p>
          </div>
          <div className="mt-10">
            <TestimonialsMarquee />
          </div>
        </div>
      </section>

      <section id="get-started" className="scroll-mt-24 bg-[#101c35] py-16 text-white sm:py-20">
        <div className="mx-auto max-w-3xl px-4 text-center sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Your next opportunity deserves better preparation.</h2>
          <p className="mt-4 text-base leading-7 text-slate-300">
            Book a live mock with a real interviewer, then sharpen with AI practice between sessions.
          </p>
          <Button
            size="lg"
            className="mt-8 bg-[#2563eb] text-white shadow-lg hover:bg-[#1d4ed8]"
            style={{ backgroundImage: 'none' }}
            onClick={() => openAuth('register')}
          >
            Find an interviewer
          </Button>
          <p className="mt-6 text-sm text-slate-400">
            Already have an account?{' '}
            <button
              type="button"
              className="font-semibold text-white underline underline-offset-2"
              onClick={() => openAuth('login')}
            >
              Sign in
            </button>
          </p>
        </div>
      </section>
    </div>
  )
}
