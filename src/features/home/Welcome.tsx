import React from 'react';
import type { LoadStage } from '../dictionary/dictionary.ts';
import type { WordList } from '../word-lists/word-lists.ts';

interface WelcomeProps {
  version: string;
  wordLists: WordList[];
  onOpenAlphabet?: () => void;
  onOpenGrammar?: () => void;
  onOpenList?: (list: WordList) => void;
  onAbout?: () => void;
  boot?: boolean;
  stage?: LoadStage;
  downloadBytes?: number;
  downloadProgress?: number;
  onDownload?: () => void;
}

export function Welcome({
  version,
  wordLists,
  onOpenAlphabet,
  onOpenGrammar,
  onOpenList,
  onAbout,
  boot = false,
  stage,
  downloadBytes,
  downloadProgress = 0,
  onDownload,
}: WelcomeProps) {
  const size = new Intl.NumberFormat('lt-LT', { maximumFractionDigits: 1 }).format(
    (downloadBytes ?? 0) / 1_000_000,
  );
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
                      onOpenList(list);
                    }}
                  >
                    {list.name}
                  </a>
                ))}
              </div>
            )}
          </section>
        )}
        {boot ? (
          <section className="dictionary-download" aria-label="Žodyno failai">
            {stage === 'checking' && <p role="status">Tikrinami išsaugoti žodyno failai…</p>}
            {(stage === 'download' || stage === 'download-error') && (
              <>
                {stage === 'download-error' && (
                  <p role="alert">Nepavyko atsisiųsti žodyno failų. Bandykite dar kartą.</p>
                )}
                <button type="button" className="welcome-download" onClick={onDownload}>
                  {stage === 'download-error' ? 'Bandyti dar kartą' : 'Atsisiųsti žodyno failus'}
                  {downloadBytes > 0 && ` (${size} MB)`}
                </button>
                <p>Atsisiuntus failus, žodynu galima naudotis ir be interneto.</p>
              </>
            )}
            {stage === 'downloading' && (
              <div role="status" className="download-progress">
                <label htmlFor="dictionaryProgress">
                  Atsisiunčiami žodyno failai… {downloadProgress} %
                </label>
                <progress id="dictionaryProgress" max={100} value={downloadProgress} />
              </div>
            )}
          </section>
        ) : (
          <p className="dictionary-ready" role="status">
            Žodynas paruoštas darbui!
          </p>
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
