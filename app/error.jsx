'use client';

export default function ErrorPage() {
  return (
    <main className="wrap">
      <div className="welcome" style={{ paddingTop: 64 }}>
        <img src="/icons/icon-192.png" alt="" />
        <h1>Hisaab couldn’t load this screen</h1>
        <p>Reload the page to try again. Your saved expenses and balances are still there.</p>
        <button className="btn block" onClick={() => window.location.reload()}>Reload page</button>
        <a className="btn ghost block" href="/" style={{ marginTop: 12 }}>Go to sign in</a>
      </div>
    </main>
  );
}
