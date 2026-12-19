import Link from "next/link";
import Image from "next/image";
import { ArrowDown, ArrowUpRight, Check, BookOpen, Layers, CalendarDays } from "lucide-react";
import { Brand } from "./icon";
import { guides, guidePaths, isGuidePath } from "@/config/guides";

export function PublicGuide({ path, embedded = false }: {path: string; embedded?: boolean}) {
  if (!isGuidePath(path)) return null;
  const guide = guides[path];
  const Heading = embedded ? "h2" : "h1";
  const Subheading = embedded ? "h3" : "h2";
  const Content = embedded ? "div" : "main";
  const Feature = path === "/board" || path === "/backlog" ? Layers :
    path === "/journal" || path === "/team-logbook" ? BookOpen : CalendarDays;

  return (
    <div className="guide" id="guide">
      <header className="guide-top">
        <Link className="guide-brand" href="/" aria-label="TaskFlow home"><Brand /></Link>
        <nav aria-label="Product">
          <Link href="/personal#guide">Personal tasks</Link>
          <Link href="/board#guide">Scrum board</Link>
          <Link href="/journal#guide">Logbook</Link>
        </nav>
        <a className="guide-action" href={embedded ? "#sign-in" : "#features"}>
          {embedded ? "Back to sign in" : "All features"}
          <ArrowDown aria-hidden="true" size={16} />
        </a>
      </header>
      <Content>
        <section className="guide-hero" aria-labelledby="guide-heading">
          <div>
            <p className="guide-label"><Feature size={17} aria-hidden="true" />{guide.label}</p>
            <Heading id="guide-heading">{guide.heading}</Heading>
            <p className="guide-lead">{guide.description}</p>
            <Link className="guide-primary" href={path === "/personal" ? "/journal#guide" : "/personal#guide"}>
              {path === "/personal" ? "Explore daily logbooks" : "Explore personal tasks"}
              <ArrowUpRight aria-hidden="true" size={19} />
            </Link>
          </div>
          <Image src="/team-at-work.jpg" alt="Teammates reviewing a project around a table with laptops"
            width={1080} height={900} unoptimized loading={embedded ? "lazy" : "eager"} />
        </section>
        <div className="guide-tips">
          {guide.sections.map(([heading, detail]) =>
            <section key={heading}>
              <Subheading><Check aria-hidden="true" size={22}/>{heading}</Subheading>
              <p>{detail}</p>
            </section>
          )}
        </div>
        <nav id="features" aria-labelledby="guide-topics">
          <Subheading id="guide-topics">Explore TaskFlow</Subheading>
          <div>
            {guidePaths.map((url) => (
              <Link key={url} href={url + "#guide"} aria-current={url === path ? "page" : undefined}>
                {guides[url].label}
                <ArrowUpRight aria-hidden="true" size={16}/>
              </Link>
            ))}
          </div>
        </nav>
      </Content>
      <footer><span>© 2026 TaskFlow™</span><Link href="/support#guide">Help and support <ArrowUpRight size={16} aria-hidden="true" /></Link></footer>
    </div>
  );
}
