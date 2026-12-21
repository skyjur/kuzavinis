import React from 'react';
import type { WordList } from '../word-lists/word-lists.ts';

interface WelcomeProps {
  version: string;
  wordLists: WordList[];
  onOpenAlphabet?: () => void;
  onOpenGrammar?: () => void;
  onOpenList?: (list: WordList) => void;
  onAbout?: () => void;
  boot?: boolean;
  bootError?: boolean;
}

export function Welcome({
  version,
  wordLists,
  onOpenAlphabet,
  onOpenGrammar,
  onOpenList,
  onAbout,
  boot = false,
  bootError = false,
}: WelcomeProps) {
  return (
    <div className="welcome">
      <div className="welcome-inner">
        <a
          className="faculty-credit"
          href="https://www.flf.vu.lt/institutai/arksi/struktura/kfk/lotynu-lietuviu-kalbu-zodynas"
          target="_blank"
          rel="noopener noreferrer"
          title="Originalus žodynas"
        >
          <img
            className="faculty-logo"
            src="assets/flf-logo.svg"
            alt="Vilniaus universitetas – Filologijos fakultetas"
            width={900}
            height={400}
          />
        </a>
        <h1>Lotynų–lietuvių kalbų žodynas</h1>
        <div className="welcome-author">Kazimieras Kuzavinis</div>
        <div className="welcome-edition">2-asis leidimas · 2007 m.</div>
        <button type="button" className="welcome-alphabet" onClick={onOpenAlphabet} disabled={boot}>
          Abėcėlinis indeksas
        </button>
        <button type="button" className="welcome-alphabet" onClick={onOpenGrammar} disabled={boot}>
          Gramatinis indeksas
        </button>
        {!boot && (
          <section className="word-lists" hidden={wordLists.length === 0}>
            {wordLists.length > 0 && (
              <div className="word-list-home-links">
                {/* Legacy lists have no IDs. This snapshot is mounted afresh on each navigation. */}
                {wordLists.map((list, index) => (
                  <a
                    key={index}
                    className="word-list-home-link"
                    href="#"
                    onClick={(event) => {
                      event.preventDefault();
                      onOpenList?.(list);
                    }}
                  >
                    {list.name}
                  </a>
                ))}
              </div>
            )}
          </section>
        )}
        <p>
          Atsisiuntus visus žodyno duomenis, galima naudotis ir be interneto, jei naršyklė juos
          išsaugo.
        </p>
        {boot && (
          <div className="boot-note" id="bootNote" role="status">
            {bootError ? 'Nepavyko įkelti paieškos indekso.' : 'Įkeliamas paieškos indeksas…'}
          </div>
        )}
        <button
          type="button"
          className="welcome-install"
          id={boot ? 'bootInstall' : undefined}
          aria-haspopup="dialog"
        >
          Įdiegti programėlę
        </button>
        <div className="welcome-source">
          <div className="student-credit">
            {'Neoficiali VU studento programėlė · '}
            <span className="project-name">Kuzavinis</span>
            {' · '}
            <span className="welcome-version">{version}</span>
          </div>
          <button
            type="button"
            className="welcome-about"
            id={boot ? 'bootAbout' : undefined}
            aria-haspopup="dialog"
            onClick={onAbout}
          >
            © Autorių teisės ir licencijos
          </button>
        </div>
      </div>
    </div>
  );
}
