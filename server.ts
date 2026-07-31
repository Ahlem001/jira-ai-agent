import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import fs from "fs";
import open from "open";

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;

  app.use(express.json());

  // Local file-based Database Setup
  const dbDir = path.join(process.cwd(), "data");
  const dbPath = path.join(dbDir, "analysis_db.json");

  // Ensure DB file and folder exist on startup
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify({}, null, 2), "utf-8");
  }

  // GET Endpoint to fetch all logged Root Causes & Action Plans
  app.get("/api/analysis", (req, res) => {
    try {
      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        res.json(JSON.parse(fileContent));
      } else {
        res.json({});
      }
    } catch (error: any) {
      console.error("Database read error:", error);
      res.status(500).json({ error: "Failed to read local database", details: error.message });
    }
  });

  // POST Endpoint to update/append logs
  app.post("/api/analysis", (req, res) => {
    try {
      const updates = req.body;
      let database: any = {};
      
      if (fs.existsSync(dbPath)) {
        const fileContent = fs.readFileSync(dbPath, "utf-8");
        database = JSON.parse(fileContent);
      }

      // Merge current backend data with incoming updates
      const updatedDatabase = {
        ...database,
        ...updates
      };

      const nextContent = JSON.stringify(updatedDatabase, null, 2);
      const currentContent = fs.existsSync(dbPath)
        ? fs.readFileSync(dbPath, "utf-8")
        : "";

      if (currentContent !== nextContent) {
        fs.writeFileSync(dbPath, nextContent, "utf-8");
      }

      res.json({ success: true, count: Object.keys(updatedDatabase).length });
    } catch (error: any) {
      console.error("Database write error:", error);
      res.status(500).json({ error: "Failed to save to local database", details: error.message });
    }
  });

  // Jira Proxy Endpoint
  app.post("/api/jira/proxy", async (req, res) => {
    const { email, token, method, path: jiraPath, params, data } = req.body;
    console.log("JIRA REQUEST:");
    console.log({
    email,
    path:jiraPath,
    method
    });
    
    // Always use the fixed Jira URL
    const baseUrl = "https://qwen-test.atlassian.net";

    if (!token) {
      return res.status(400).json({ error: "Missing Jira Token" });
    }
    
    // Determine auth header
    let authHeader = "";
    if (email) {
      // Standard Basic Auth (username:password or username:PAT)
      authHeader = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;
    } else {
      // Fallback to Bearer if no username is provided (assume PAT)
      authHeader = `Bearer ${token}`;
    }

    try {
      console.log({
          email,
          tokenLength: token?.length,
          jiraPath,
          method,
          baseUrl,
        });
      console.log("BASE URL:", baseUrl);
      console.log("FULL URL:", `${baseUrl}${jiraPath}`);

        console.log("AUTH TYPE:", authHeader.startsWith("Basic"));
        console.log("AUTH LENGTH:", authHeader.length);  
        console.log("HTTP_PROXY:", process.env.HTTP_PROXY);
        console.log("HTTPS_PROXY:", process.env.HTTPS_PROXY);   
        const response = await axios({
            method: method || "GET",
            url: `${baseUrl}${jiraPath}`,
            headers: {
              Authorization: authHeader,
              Accept: "application/json",
              "Content-Type": "application/json",
              "User-Agent": "Mozilla/5.0"
            },
            params,
            ...(method !== "GET" && { data }),
            timeout: 30000,
            proxy: false
          });
      res.json(response.data);
    } catch (error: any) {
      console.error("Jira Proxy Error:", {
        message: error.message,
        status: error.response?.status,
        url: `${baseUrl}${jiraPath}`,
        data: error.response?.data
      });

      const status = error.response?.status || 500;
      const errorData = error.response?.data;
      
      // If the error is an HTML page (common on Data Center 401s), send a clean JSON error
      if (typeof errorData === 'string' && (errorData.includes('<!doctype html>') || errorData.includes('<html>'))) {
        return res.status(status).json({ 
          error: "Jira Connection Error", 
          details: `The Jira server returned an error (Status ${status}). This often happens with Data Center when auth fails or a firewall blocks the request.` 
        });
      }
      
      res.status(status).json(errorData || { error: error.message || "Failed to connect to Jira" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        watch: {
          ignored: ["**/data/**"],
        },
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
  const url = `http://localhost:${PORT}`;
  console.log(`Server running on ${url}`);
  open(url);
});
}

startServer();
