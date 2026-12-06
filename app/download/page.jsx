import styles from './page.module.css';

export const metadata = {
  title: 'Download Hisaab for Android',
  description: 'Get the Hisaab Android app to split bills with your friends.',
  robots: { index: false, follow: false },
};

export default function DownloadPage() {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="download-title">
        <img className={styles.icon} src="/icons/icon-192.png" width="88" height="88" alt="" />
        <p className={styles.eyebrow}>HISAAB FOR ANDROID</p>
        <h1 id="download-title">Split bills. Stay square.</h1>
        <p className={styles.description}>
          Your groups, expenses, and balances—all together on your phone.
        </p>
        <a className={styles.download} href="/downloads/Hisaab-1.1.1.apk" download="Hisaab.apk">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4" />
          </svg>
          Download for Android
        </a>
        <p className={styles.details}>Version 1.1.1 · Android 8.0 or newer · 1.2 MB</p>
        <div className={styles.instructions}>
          <h2>Getting started</h2>
          <p>Open the downloaded APK and tap Install. If Android asks, allow your browser to install apps.</p>
          <p>Then open Hisaab and sign in with your Hisaab username and password.</p>
        </div>
      </section>
    </main>
  );
}
