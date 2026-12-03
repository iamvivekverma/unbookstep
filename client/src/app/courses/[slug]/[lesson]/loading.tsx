/** Shown while a lesson opens: the same three-column frame, so the page does not jump when the text arrives. */
export default function LessonLoading() {
  return (
    <div className="reader" aria-busy="true" aria-label="Loading the lesson">
      <div className="reader-layout">
        <div className="reader-grid">
          <aside className="reader-side-col">
            <div className="reader-course">
              <span className="reader-skeleton" style={{ width: "40%", height: 10 }} />
              <span className="reader-skeleton" style={{ width: "85%", height: 16, marginTop: 14 }} />
              <span className="reader-skeleton" style={{ height: 5, marginTop: 18 }} />
            </div>
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="reader-skeleton" style={{ width: `${70 + ((index * 13) % 25)}%`, margin: "18px 12px 0" }} />
            ))}
          </aside>
          <div className="reader-main">
            <span className="reader-skeleton" style={{ width: "30%", height: 12 }} />
            <span className="reader-skeleton" style={{ width: "80%", height: 40, marginTop: 20 }} />
            <span className="reader-skeleton" style={{ width: "60%", height: 18, marginTop: 20 }} />
            {Array.from({ length: 8 }, (_, index) => (
              <span key={index} className="reader-skeleton" style={{ width: `${88 - ((index * 7) % 30)}%`, marginTop: index % 4 === 0 ? 34 : 14 }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
