// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import { WorkspacePowerupsSection } from './settings/WorkspacePowerupsSection'

export function RemoteHub() {
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '24px 32px' }}>
      <div
        className="settings-modal"
        style={{
          position: 'static',
          width: '100%',
          maxWidth: 960,
          height: 'auto',
          margin: '0 auto',
          background: 'transparent',
          border: 'none',
          boxShadow: 'none',
          display: 'block',
          padding: 0
        }}
      >
        <div style={{ marginBottom: 18 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Remote &amp; Workspace Hub</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, opacity: 0.7 }}>
            Mobile/Web Companion remote control, Docker &amp; SSH execution targets, Filesystem Checkpoints, Live Previews, Rules Sync, and Live Quotas.
          </p>
        </div>
        <WorkspacePowerupsSection active />
      </div>
    </div>
  )
}
