import { CategoryThumb, Icon } from "../components/icons";

/** Logo above the form on phones, where the side panel is hidden. */
export function AuthBrand() {
  return (
    <div className="brand auth-brand">
      <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="7" />
        <path d="M8 22l8-12 8 12M11.5 17h9" />
      </svg>
      <div className="brand-word">ArrowDistrib</div>
    </div>
  );
}

/** Branded left panel shared by sign-in, signup and email confirmation. */
export default function AuthSide() {
  return (
    <aside className="auth-side">
      <div className="brand">
        <svg className="brand-mark light" viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="7" />
          <path d="M8 22l8-12 8 12M11.5 17h9" />
        </svg>
        <div className="brand-word">ArrowDistrib</div>
      </div>

      <div>
        <h1>Wholesale ordering for <em>cafés, hotels</em> and restaurants</h1>
        <p className="lede">One trade account for your whole team, with live stock, your negotiated prices and every order tracked to delivery.</p>

        {/* A static preview of the product: what an order looks like inside the app */}
        <div className="preview" aria-hidden="true">
          <div className="preview-head">
            <span><b>ORD-000128</b>Cedar Street Cafe</span>
            <span className="badge violet"><i />Shipped</span>
          </div>
          <div className="preview-steps">
            {["Placed", "Approved", "Shipped", "Delivered"].map((s, i) => (
              <span key={s} className={i < 3 ? "done" : ""}><i>{i < 3 && <Icon.check size={11} strokeWidth={3.4} />}</i>{s}</span>
            ))}
          </div>
          <div className="preview-lines">
            <div><span className="product-cell"><CategoryThumb category="Beverages" /><span>Arabica Coffee Beans 1kg<small>12 units</small></span></span><span>€210.90</span></div>
            <div><span className="product-cell"><CategoryThumb category="Dairy & Alternatives" /><span>Oat Milk Barista 1L<small>48 units</small></span></span><span>€109.44</span></div>
            <div className="preview-total"><span>Total incl. VAT</span><span>€337.86</span></div>
          </div>
        </div>

        <ul className="feature-list">
          <li><Icon.stock size={16} /><span>Live stock, reserved the moment you order</span></li>
          <li><Icon.invoice size={16} /><span>Invoices and PDFs on 30-day terms</span></li>
          <li><Icon.shield size={16} /><span>Every action recorded in an audit trail</span></li>
        </ul>
      </div>

      <div className="auth-foot">Demo environment — all companies, products and orders are simulated.</div>
    </aside>
  );
}
