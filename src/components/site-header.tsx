import Link from "next/link";
import { Icon } from "@/components/icon";

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="wordmark" aria-label="Twiggy home"><span className="brand-leaf">t</span>twiggy<span className="wordmark-period">.</span></Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <Link href="/restaurants">Explore</Link><Link href="/genie">Genie AI <span className="nav-spark">✳</span></Link><a href="#how-it-works">Our story</a>
        </nav>
        <div className="header-actions"><a className="location-pill" href="/restaurants"><Icon name="pin" /> Bengaluru <span>⌄</span></a><Link href="/genie" className="header-cta">Start an order <Icon name="arrow" /></Link><Link href="/restaurants" className="mobile-menu" aria-label="Explore restaurants"><Icon name="menu" /></Link></div>
      </div>
    </header>
  );
}
