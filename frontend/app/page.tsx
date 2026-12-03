import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Languages,
  MessageCircle,
  Printer,
  Store,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/site/logo";
import { PosDemo } from "@/components/site/pos-demo";
import { formatINR } from "@/lib/utils";

const NAV = [
  { href: "#features", label: "Features" },
  { href: "#how", label: "How it works" },
  { href: "#faq", label: "FAQ" },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <Header />
      <main className="flex-1">
        <Hero />
        <StoreTypes />
        <Features />
        <MoreFeatures />
        <HowItWorks />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  );
}

/* ---------------------------------------------------------------- */

function Container({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[13px] font-medium text-brand">{children}</p>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-background/85 backdrop-blur">
      <Container className="flex h-14 items-center justify-between">
        <div className="flex items-center gap-8">
          <Link href="/" aria-label="KiranaPro home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="hover:text-foreground">
                {n.label}
              </a>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild variant="dark" size="sm">
            <Link href="/register">Start free</Link>
          </Button>
        </div>
      </Container>
    </header>
  );
}

function Hero() {
  return (
    <section className="border-b border-line">
      <Container className="pt-16 pb-14 sm:pt-24">
        <div className="max-w-3xl">
          <a
            href="#features"
            className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3 pl-1 text-xs text-muted hover:text-foreground"
          >
            <span className="rounded-full bg-haldi-soft px-2 py-0.5 font-medium text-[#7a5b00]">
              New
            </span>
            Udhaar reminders on WhatsApp
            <ArrowRight className="size-3" />
          </a>

          <h1 className="mt-6 text-[2.6rem] leading-[1.05] font-semibold tracking-[-0.035em] sm:text-6xl">
            Billing, stock and udhaar khata.
            <span className="block text-muted">One app for your counter.</span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            KiranaPro helps grocery shops bill faster with a barcode scanner, see what is
            running low before it runs out, and keep every customer&apos;s credit in order —
            even when the internet goes down.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/register">
                Start free for 30 days <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline">
              Book a demo
            </Button>
          </div>
          <p className="mt-4 text-sm text-subtle">
            No card needed · GST invoices · Hindi &amp; English
          </p>
        </div>

        <div className="mt-14">
          <PosDemo />
          <p className="mt-3 text-center text-xs text-subtle">
            Try it — tap items, change quantity, or switch the store offline.
          </p>
        </div>
      </Container>
    </section>
  );
}

function StoreTypes() {
  const types = ["Kirana stores", "Supermarts", "Dairy & sweets", "Medical stores", "Bakeries", "Wholesale traders"];
  return (
    <section className="border-b border-line">
      <Container className="flex flex-col gap-4 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">Made for shops that sell every day</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-foreground/80">
          {types.map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Store className="size-3.5 text-subtle" />
              {t}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/* ----------------------------- Features ----------------------------- */

function Features() {
  return (
    <section id="features" className="scroll-mt-14 border-b border-line">
      <Container className="py-20 sm:py-28">
        <div className="max-w-2xl">
          <Eyebrow>Features</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            The register, the stock book and the khata — finally in one place.
          </h2>
        </div>

        <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-3">
          <FeatureCard
            title="Know what's running low"
            body="Get alerts before stock runs out, and see which items are close to expiry."
          >
            <StockMini />
          </FeatureCard>
          <FeatureCard
            title="Udhaar khata that collects itself"
            body="Every credit sale goes into the customer's ledger. Send a reminder on WhatsApp in one tap."
          >
            <KhataMini />
          </FeatureCard>
          <FeatureCard
            title="GST reports, ready to file"
            body="Tax is worked out on every bill. Download GSTR-1 and GSTR-3B summaries at month end."
          >
            <GstMini />
          </FeatureCard>
        </div>
      </Container>
    </section>
  );
}

function FeatureCard({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col bg-surface p-6">
      <div className="flex-1 rounded-lg border border-line bg-background p-4">{children}</div>
      <h3 className="mt-6 font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
    </div>
  );
}

function StockMini() {
  const rows = [
    { name: "Toor Dal 1 kg", left: 4, of: 40 },
    { name: "Mustard Oil 1 L", left: 9, of: 36 },
    { name: "Sugar 1 kg", left: 22, of: 50 },
  ];
  return (
    <ul className="space-y-3 text-sm">
      {rows.map((r) => {
        const pct = Math.round((r.left / r.of) * 100);
        const low = pct < 15;
        return (
          <li key={r.name}>
            <div className="flex justify-between">
              <span>{r.name}</span>
              <span className={`tabular text-xs ${low ? "font-medium text-danger" : "text-muted"}`}>
                {r.left} left
              </span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-line">
              <div
                className={`h-full rounded-full ${low ? "bg-danger" : pct < 30 ? "bg-haldi" : "bg-brand"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function KhataMini() {
  const rows = [
    { name: "Ramesh Kumar", due: 1240, days: 12 },
    { name: "Sunita Devi", due: 560, days: 5 },
    { name: "Anil Tiwari", due: 2875, days: 21 },
  ];
  return (
    <ul className="divide-y divide-line text-sm">
      {rows.map((r) => (
        <li key={r.name} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
          <div>
            <p>{r.name}</p>
            <p className="text-xs text-subtle">{r.days} days</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="tabular font-medium">{formatINR(r.due)}</span>
            <span className="grid size-6 place-items-center rounded-md bg-brand-soft text-brand">
              <MessageCircle className="size-3.5" />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function GstMini() {
  const rows = [
    { rate: "0%", taxable: 48210, tax: 0 },
    { rate: "5%", taxable: 31640, tax: 1582 },
    { rate: "18%", taxable: 12480, tax: 2246.4 },
  ];
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between text-xs text-subtle">
        <span>November · GSTR-1</span>
        <span className="rounded bg-brand-soft px-1.5 py-0.5 font-medium text-brand">Ready</span>
      </div>
      <table className="mt-3 w-full">
        <thead>
          <tr className="text-left text-xs text-subtle">
            <th className="pb-1.5 font-normal">Rate</th>
            <th className="pb-1.5 text-right font-normal">Taxable</th>
            <th className="pb-1.5 text-right font-normal">Tax</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {rows.map((r) => (
            <tr key={r.rate} className="border-t border-line">
              <td className="py-1.5">{r.rate}</td>
              <td className="py-1.5 text-right">{formatINR(r.taxable)}</td>
              <td className="py-1.5 text-right">{formatINR(r.tax)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MoreFeatures() {
  const items = [
    {
      icon: WifiOff,
      title: "Works offline",
      body: "Keep billing when the internet drops. Bills sync on their own when you are back online.",
    },
    {
      icon: Printer,
      title: "Thermal printer ready",
      body: "Print on 58 mm and 80 mm receipt printers, or send the bill on WhatsApp instead of paper.",
    },
    {
      icon: Languages,
      title: "Hindi and English",
      body: "Staff can use the app in the language they are comfortable with. More languages coming.",
    },
    {
      icon: Store,
      title: "More than one counter",
      body: "Run several counters or shops. Owners, managers and cashiers each see only what they should.",
    },
  ];
  return (
    <section className="border-b border-line">
      <Container className="grid gap-x-10 gap-y-10 py-16 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ icon: Icon, title, body }) => (
          <div key={title}>
            <Icon className="size-5 text-brand" strokeWidth={1.75} />
            <h3 className="mt-4 font-semibold tracking-tight">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
          </div>
        ))}
      </Container>
    </section>
  );
}

/* --------------------------- How it works --------------------------- */

function HowItWorks() {
  const steps = [
    {
      title: "Add your products",
      body: "Import your list from Excel, or scan barcodes one by one. Common grocery items come pre-filled with HSN and GST rate.",
    },
    {
      title: "Start billing",
      body: "Plug in a USB barcode scanner and printer. Your cashier can learn the billing screen in a few minutes.",
    },
    {
      title: "Check the day's hisaab",
      body: "At closing time, see sales, profit, cash in drawer and pending udhaar on one screen — on your phone too.",
    },
  ];
  return (
    <section id="how" className="scroll-mt-14 border-b border-line">
      <Container className="py-20 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <Eyebrow>How it works</Eyebrow>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              Up and running before the evening rush.
            </h2>
            <p className="mt-4 max-w-sm text-muted">
              No server to buy and nothing to install. KiranaPro runs in the browser on the
              computer, tablet or phone you already have.
            </p>
          </div>
          <ol className="divide-y divide-line border-y border-line">
            {steps.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[3rem_1fr] gap-4 py-6">
                <span className="tabular font-mono text-sm text-subtle">0{i + 1}</span>
                <div>
                  <h3 className="font-semibold tracking-tight">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  );
}

/* -------------------------------- FAQ ------------------------------- */

function Faq() {
  const faqs = [
    {
      q: "What happens if the internet goes down?",
      a: "Billing keeps working. Bills are saved on the device and sent to the server automatically when the connection comes back.",
    },
    {
      q: "Which barcode scanners and printers work?",
      a: "Any USB or Bluetooth barcode scanner that types like a keyboard, and standard 58 mm / 80 mm thermal receipt printers.",
    },
    {
      q: "Is my data safe?",
      a: "Your data is sent over HTTPS, backed up every day to a separate location, and only people you add to your shop can see it.",
    },
    {
      q: "Can I move my existing stock list?",
      a: "Yes. Upload an Excel or CSV file with item name, price and quantity, and KiranaPro will set up your products.",
    },
  ];
  return (
    <section id="faq" className="scroll-mt-14 border-b border-line">
      <Container className="grid gap-12 py-20 sm:py-28 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
            Common questions
          </h2>
        </div>
        <div className="divide-y divide-line border-y border-line">
          {faqs.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex cursor-pointer items-center justify-between gap-4 font-medium">
                {f.q}
                <span className="text-xl leading-none text-subtle transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">{f.a}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}

/* -------------------------------- CTA ------------------------------- */

function Cta() {
  return (
    <section>
      <Container className="py-20">
        <div className="flex flex-col items-start justify-between gap-8 rounded-2xl bg-foreground px-8 py-12 text-background sm:px-12 md:flex-row md:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-[-0.03em]">
              Close today&apos;s hisaab in minutes.
            </h2>
            <p className="mt-2 text-background/60">Free for 30 days. Set up in under an hour.</p>
          </div>
          <div className="flex gap-3">
            <Button asChild size="lg" className="bg-background text-foreground hover:bg-background/90">
              <Link href="/register">
                Start free <ArrowRight />
              </Link>
            </Button>
            <Button
              size="lg"
              variant="ghost"
              className="text-background/80 hover:bg-white/10 hover:text-background"
            >
              Talk to us <ArrowUpRight />
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}

function Footer() {
  const cols = [
    { title: "Product", links: ["Billing", "Inventory", "Udhaar khata", "GST reports"] },
    { title: "Company", links: ["About", "Contact", "Careers"] },
    { title: "Legal", links: ["Privacy", "Terms"] },
  ];
  return (
    <footer className="border-t border-line">
      <Container className="grid gap-10 py-12 sm:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-muted">
            Billing and stock management for India&apos;s neighbourhood stores.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-medium">{c.title}</p>
            <ul className="mt-3 space-y-2 text-sm text-muted">
              {c.links.map((l) => (
                <li key={l}>
                  <a href="#" className="hover:text-foreground">
                    {l}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Container>
      <Container className="border-t border-line py-6 text-xs text-subtle">
        © KiranaPro. Made in India.
      </Container>
    </footer>
  );
}
