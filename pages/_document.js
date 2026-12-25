// pages/_document.js — fonts yahan ek jagah.
// Design system: Inter body/UI ka ekmatra font hai (weights
// 400/500/600/700 jo asal mein use hote hain); Syne sirf
// landing/display headings ke liye. DM Sans hata diya — pages
// use Inter se override kar dete the, poori family bekaar
// download hoti thi. Icons lucide-react (tree-shaken SVG) hain,
// koi icon-font stylesheet nahi.
import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Syne:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
