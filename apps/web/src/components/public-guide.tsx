import Link from "next/link";
import Image from "next/image";
import { ArrowDown, ArrowUpRight, Check, BookOpen, Layers, CalendarDays } from "lucide-react";
import { Brand } from "./icon";
import { guides, guidePaths, isGuidePath } from "@/config/guides";
import { publicOnly, publicPath } from "@/config/seo";

function guideLink(path: keyof typeof guides) {
  return publicPath(path) + (publicOnly ? "#guide" : "");
}

export function PublicGuide({ path }: { path: string }) {
  if (!isGuidePath(path)) return null;
  const guide = guides[path];
  const Feature = path === "/board" || path === "/backlog" ? Layers :
    path === "/journal" || path === "/team-logbook" ? BookOpen : CalendarDays;

  return (
    <div className="guide" id="guide">
      <header className="guide-top">
        <Link className="guide-brand" href="/" aria-label="TaskFlow home"><Brand /></Link>
        <nav aria-label="Product">
          <Link href={guideLink("/personal")}>Personal tasks</Link>
          <Link href={guideLink("/board")}>Scrum board</Link>
          <Link href={guideLink("/journal")}>Logbook</Link>
        </nav>
        <a className="guide-action" href="#features">
          All features
          <ArrowDown aria-hidden="true" size={16} />
        </a>
      </header>
      <main>
        <section className="guide-hero" aria-labelledby="guide-heading">
          <div>
            <p className="guide-label"><Feature size={17} aria-hidden="true" />{guide.label}</p>
            <h1 id="guide-heading">{guide.heading}</h1>
            <p className="guide-lead">{guide.description}</p>
            <Link className="guide-primary" href={publicOnly ? guideLink(path === "/personal" ? "/journal" : "/personal") : path}>
              {!publicOnly ? "Open in TaskFlow" : path === "/personal" ? "Explore daily logbooks" : "Explore personal tasks"}
              <ArrowUpRight aria-hidden="true" size={19} />
            </Link>
          </div>
          <Image src="/team-at-work.jpg" alt="Teammates reviewing a project around a table with laptops"
            width={1080} height={900} unoptimized loading="eager" />
        </section>
        <div className="guide-tips">
          {guide.sections.map(([heading, detail]) =>
            <section key={heading}>
              <h2><Check aria-hidden="true" size={22}/>{heading}</h2>
              <p>{detail}</p>
            </section>
          )}
        </div>
        <nav id="features" aria-labelledby="guide-topics">
          <h2 id="guide-topics">Explore TaskFlow</h2>
          <div>
            {guidePaths.map((url) => (
              <Link key={url} href={guideLink(url)} aria-current={url === path ? "page" : undefined}>
                {guides[url].label}
                <ArrowUpRight aria-hidden="true" size={16}/>
              </Link>
            ))}
          </div>
        </nav>
      </main>
      <footer><span>© 2026 TaskFlow™</span><Link href={guideLink("/support")}>Help and support <ArrowUpRight size={16} aria-hidden="true" /></Link></footer>
    </div>
  );
}
