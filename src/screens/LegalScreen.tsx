import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import type { LegalPages } from '../lib/parseApprovedLegalPages';
import LegalLinks from '../components/legal/LegalLinks';
import '../street/ui/aero.css';
import '../styles/accountLegal.css';

export default function LegalScreen({ pages, page }: { pages: LegalPages; page: 'privacy' | 'terms' | 'imprint' }) {
  const content = pages[page];
  const heading = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();

  // RouteScrollToTop owns the document viewport. Move focus off the footer
  // even when a reader follows the link to the current document again.
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [page, key]);

  return <main className="aero-page account-legal">
    <article aria-labelledby="legal-title">
      <Link to="/" className="legal-home" aria-label="Zur RUNNIT-Startseite">
        <ArrowLeft className="aero-glass" aria-hidden="true" />
        <img src="/street/wordmark.svg" width={840} height={216} alt="RUNNIT" />
      </Link>
      <div className="aero-glass legal-document">
        <header>
          <p>Rechtliche Informationen</p>
          <h1 id="legal-title" ref={heading} tabIndex={-1}>{content.title}</h1>
          <p>Stand {pages.version}</p>
        </header>
        {content.sections.map((section, i) => <section key={i}>
          <h2>{section.heading}</h2>
          <p>{section.body}</p>
        </section>)}
        <LegalLinks />
      </div>
    </article>
  </main>;
}
