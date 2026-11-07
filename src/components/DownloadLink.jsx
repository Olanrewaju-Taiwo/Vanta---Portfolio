import React, { useState } from "react";

export default function DownloadLink({ href, fileName, children, style }) {
  const [error, setError] = useState("");

  const download = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const response = await fetch(href);
      if (!response.ok) throw new Error(`Download failed (${response.status}).`);
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName || "download";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
    } catch (downloadError) {
      setError(downloadError?.message || "The file could not be downloaded.");
    }
  };

  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <a href={href} onClick={download} style={style}>{children}</a>
      {error && (
        <span role="alert" style={{ fontSize: 11, color: "var(--danger)" }}>
          {error} <a href={href} target="_blank" rel="noreferrer">Open file instead</a>
        </span>
      )}
    </span>
  );
}
