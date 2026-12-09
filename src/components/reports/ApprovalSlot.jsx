/**
 * components/reports/ApprovalSlot.jsx
 *
 * Mounts the approvals engine's <ApprovalPanel> (Phase 2 core workstream,
 * src/components/ApprovalPanel.jsx). Resolved through import.meta.glob so the
 * reports screens build and test whether or not that file has landed yet;
 * until it does, a notice explains that sign-off is unavailable. The server
 * enforces approval regardless (approvals.assertApproved).
 */
import React from "react";

const mods = import.meta.glob("../ApprovalPanel.jsx", { eager: true });
const ApprovalPanel = mods["../ApprovalPanel.jsx"]?.default ?? null;

export const approvalPanelAvailable = !!ApprovalPanel;

export default function ApprovalSlot({ subjectType, subjectId, title, canEdit }) {
  if (ApprovalPanel) return <ApprovalPanel subjectType={subjectType} subjectId={subjectId} title={title} canEdit={canEdit} />;
  return (
    <div data-testid="approval-unavailable" style={{ padding: "12px 14px", borderRadius: 10, border: "1px dashed var(--cardBorder)", color: "var(--textMuted)", fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
      <span className="material-symbols-outlined" style={{ fontSize: 18 }}>approval</span>
      Approval workflow is not available yet. Sign-off is still enforced on the server.
    </div>
  );
}
