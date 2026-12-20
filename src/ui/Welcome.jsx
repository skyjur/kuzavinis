import React from 'react';

/** The loaded homepage. Application state and navigation remain owned by the legacy shell. */
export function Welcome({
  version,
  wordLists,
  onOpenAlphabet,
  onOpenGrammar,
  onOpenList,
  onAbout,
}) {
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
        <button type="button" className="welcome-alphabet" onClick={onOpenAlphabet}>
          Abėcėlinis indeksas
        </button>
        <button type="button" className="welcome-alphabet" onClick={onOpenGrammar}>
          Gramatinis indeksas
        </button>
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
        <p>
          Atsisiuntus visus žodyno duomenis, galima naudotis ir be interneto, jei naršyklė juos
          išsaugo.
        </p>
        <button type="button" className="welcome-install" aria-haspopup="dialog">
          Įdiegti programėlę
        </button>
        <div className="welcome-source">
          <div className="student-credit">
            {'Neoficiali VU studento programėlė · '}
            <span className="project-name">Kuzavinis</span>
            {' · '}
            <span className="welcome-version">{version}</span>
          </div>
          <button type="button" className="welcome-about" aria-haspopup="dialog" onClick={onAbout}>
            © Autorių teisės ir licencijos
          </button>
        </div>
      </div>
    </div>
  );
}
