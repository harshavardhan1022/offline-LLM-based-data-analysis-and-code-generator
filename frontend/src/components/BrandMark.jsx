import React from "react";
import { IconBarChart, IconShield } from "./Icons";

export function BrandMark({ admin = false, subtitle = "Local-first workspace" }) {
  return (
    <div className="brand-row">
      <div className={`brand-mark ${admin ? "brand-mark--admin" : ""}`} aria-hidden="true">
        {admin ? <IconShield size={18} /> : <IconBarChart size={18} />}
      </div>
      <div>
        <div className="brand-name">
          Local Data Analyst{admin ? " · Admin" : ""}
        </div>
        {subtitle ? <div className="brand-sub">{subtitle}</div> : null}
      </div>
    </div>
  );
}
