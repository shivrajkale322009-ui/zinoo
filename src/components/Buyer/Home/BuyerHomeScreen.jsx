import FeedBannerCarousel from '../../FeedBannerCarousel';

export default function BuyerHomeScreen({ children, mobileHeader = null, showBannerBeforeContent = true }) {
  return (
    <main className="buyer-primary-screen buyer-home-screen" aria-label="Buyer home">
      <div className="buyer-primary-screen-inner">
        {mobileHeader}
        {showBannerBeforeContent && <FeedBannerCarousel />}
        {children}
      </div>
    </main>
  );
}
