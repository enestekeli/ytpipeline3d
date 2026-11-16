// MCP araçlarını Claude Code oturumu olmadan, doğrudan yardımcıya karşı çalıştırır (varsayılan port 8770;
// PORT ortam değişkeniyle değişir). Oturumdaki MCP sunucusu başka repoya bağlıyken bu repodaki araçları
// sınamak ya da kullanmak için.
// node mcp.cjs <arac> [json-argüman]
const path = require("path");
const fs = require("fs");
const KOK = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || 8770);
const [arac, argJson] = process.argv.slice(2);
const mcp = require(path.join(KOK, "ffmpeg-helper", "mcp", "sunucu.js"));
const anahtar = JSON.parse(fs.readFileSync(path.join(KOK, ".mcp", `helper-${PORT}.json`), "utf8")).anahtar;
(async () => {
	const h = { port: PORT, anahtar };
	const d = await fetch(`http://127.0.0.1:${PORT}/mcp/claude/durum`, { headers: { Authorization: "Bearer " + anahtar } }).then((r) => r.json());
	h.kanal = d.kanal || "bina-sirlari";
	if (arac === "durum") { console.log(JSON.stringify(d)); process.exit(0); }
	mcp._seciciKur(async () => h);
	const a = mcp.ARACLAR.find((x) => x.name === arac);
	if (!a) throw new Error("araç yok: " + arac);
	const r = await a.calistir(argJson ? JSON.parse(argJson) : {});
	console.log(typeof r === "string" ? r : JSON.stringify(r, null, 1));
	process.exit(0);
})().catch((e) => { console.error("HATA:", e.message); process.exit(1); });
