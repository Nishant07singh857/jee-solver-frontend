// pages/_document.js — fonts yahan ek jagah (P2).
// P3 final integration: Font Awesome poora CSS har page par
// render-blocking load hota tha sirf kuch icons ke liye; saare
// icons ab lucide-react (tree-shaken SVG) hain, isliye FA
// stylesheet gaya.
import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Syne:wght@600;700;800&family=DM+Sans:wght@400;500;700&display=swap"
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
