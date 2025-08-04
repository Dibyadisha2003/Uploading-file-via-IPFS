require("dotenv").config();
const express = require("express");
const fileUpload = require("express-fileupload");
const axios = require("axios");
const FormData = require("form-data");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3000;

app.use(fileUpload());
app.use(express.static("public"));

const TEMP_DIR = path.join(__dirname, "temp");
if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR);

// Upload to IPFS (via Pinata)
app.post("/upload", async (req, res) => {
  if (!req.files || !req.files.file) {
    return res.status(400).send("No file uploaded.");
  }

  const files = Array.isArray(req.files.file) ? req.files.file : [req.files.file];
  const results = [];

  for (const file of files) {
    const filePath = path.join(TEMP_DIR, file.name);
    await file.mv(filePath);

    const form = new FormData();
    form.append("file", fs.createReadStream(filePath));
    form.append("pinataMetadata", JSON.stringify({ name: file.name }));

    try {
      const response = await axios.post("https://api.pinata.cloud/pinning/pinFileToIPFS", form, {
        maxBodyLength: Infinity,
        headers: {
          ...form.getHeaders(),
          pinata_api_key: process.env.PINATA_API_KEY,
          pinata_secret_api_key: process.env.PINATA_SECRET_API_KEY,
        },
      });

      results.push({
        fileName: file.name,
        ipfsHash: response.data.IpfsHash,
        url: `https://ipfs.io/ipfs/${response.data.IpfsHash}`,
      });

    } catch (err) {
      console.error(err.message);
    } finally {
      fs.unlinkSync(filePath); // Clean up
    }
  }

  res.json({ success: true, files: results });
});

// Fetch all pinned files from Pinata
app.get("/files", async (req, res) => {
  try {
    const response = await axios.get("https://api.pinata.cloud/data/pinList", {
      headers: {
        pinata_api_key: process.env.PINATA_API_KEY,
        pinata_secret_api_key: process.env.PINATA_SECRET_API_KEY,
      },
      params: {
        status: "pinned",
        pageLimit: 100,
      },
    });

    const files = response.data.rows.map(file => ({
      ipfsHash: file.ipfs_pin_hash,
      fileName: file.metadata.name || "Unnamed File",
      date: file.date_pinned,
    }));

    res.json({ files });
  } catch (err) {
    console.error("Failed to fetch from Pinata:", err.message);
    res.status(500).json({ error: "Failed to load files from Pinata" });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
