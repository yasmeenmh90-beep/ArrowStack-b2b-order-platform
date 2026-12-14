import { Icon } from "../components/icons";

/** Left-hand panel shared by the sign-in and signup pages. */
export default function AuthSide() {
  return (
    <aside className="auth-side">
      <div className="brand" style={{ padding: 0 }}>
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="7" />
          <path d="M8 22l8-12 8 12M11.5 17h9" />
        </svg>
        <div className="brand-word">ArrowDistrib</div>
      </div>
      <div>
        <h1>Wholesale ordering for cafés, hotels and restaurants</h1>
        <p className="lede">One trade account for your whole team, with live stock and every order tracked from approval to delivery.</p>
        <ul className="feature-list">
          <li>
            <span className="fi"><Icon.stock size={16} /></span>
            <div><b>Live stock levels</b><span>Order only what's on the shelf. Stock is reserved the moment you check out.</span></div>
          </li>
          <li>
            <span className="fi"><Icon.truck size={16} /></span>
            <div><b>Order tracking</b><span>See each order move from approved to shipped to delivered.</span></div>
          </li>
          <li>
            <span className="fi"><Icon.invoice size={16} /></span>
            <div><b>Invoices on 30-day terms</b><span>Issued automatically when your order is approved.</span></div>
          </li>
        </ul>
      </div>
      <div className="auth-foot">Demo environment — all companies, products and orders are simulated.</div>
    </aside>
  );
}
