export default function Loading() {
  return (
    <main className="inner-page" aria-busy="true" aria-label="Loading courses">
      <div className="course-grid cg-page cg-skeleton" style={{ marginTop: 64 }}>
        {Array.from({ length: 6 }, (_, index) => (
          <div className="cc cc-skeleton" key={index} />
        ))}
      </div>
    </main>
  );
}
