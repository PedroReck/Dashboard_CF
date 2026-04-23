require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const mysql = require("mysql2/promise");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
const publicDir = path.join(__dirname, "..", "public");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "controle_financeiro",
  waitForConnections: true,
  connectionLimit: 10
});

app.use(cors());
app.use(express.json());
app.use(express.static(publicDir));

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Token ausente." });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (error) {
    return res.status(401).json({ error: "Token inválido." });
  }
}

async function ensureCategory(nome, bucket, tipoGasto) {
  const [rows] = await pool.execute(
    "SELECT id FROM categorias WHERE nome = ? AND tipo_gasto = ? LIMIT 1",
    [nome, tipoGasto]
  );
  if (rows.length) return rows[0].id;

  const [insert] = await pool.execute(
    "INSERT INTO categorias (nome, bucket, tipo_gasto, ativo) VALUES (?, ?, ?, 1)",
    [nome, bucket, tipoGasto]
  );
  return insert.insertId;
}

app.post("/api/auth/register", async (req, res) => {
  try {
    const { nome, senha } = req.body || {};
    if (!nome || !senha) {
      return res.status(400).json({ error: "Nome e senha são obrigatórios." });
    }

    const [existing] = await pool.execute("SELECT id FROM usuarios WHERE nome = ? LIMIT 1", [nome]);
    if (existing.length) {
      return res.status(409).json({ error: "Nome já cadastrado." });
    }

    const senhaHash = await bcrypt.hash(senha, 10);
    await pool.execute("INSERT INTO usuarios (nome, senha_hash) VALUES (?, ?)", [nome, senhaHash]);
    return res.json({ message: "Cadastro realizado com sucesso." });
  } catch (error) {
    console.error("Erro em /api/auth/register:", error);
    return res.status(500).json({ error: "Erro ao cadastrar usuário." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { nome, senha } = req.body || {};
    if (!nome || !senha) {
      return res.status(400).json({ error: "Nome e senha são obrigatórios." });
    }

    const [rows] = await pool.execute(
      "SELECT id, nome, senha_hash FROM usuarios WHERE nome = ? LIMIT 1",
      [nome]
    );
    if (!rows.length) return res.status(401).json({ error: "Usuário ou senha inválidos." });

    const user = rows[0];
    const ok = await bcrypt.compare(senha, user.senha_hash);
    if (!ok) return res.status(401).json({ error: "Usuário ou senha inválidos." });

    const token = jwt.sign({ userId: user.id, nome: user.nome }, JWT_SECRET, { expiresIn: "7d" });
    return res.json({ token, user: { id: user.id, nome: user.nome } });
  } catch (error) {
    console.error("Erro em /api/auth/login:", error);
    return res.status(500).json({ error: "Erro ao autenticar." });
  }
});

app.get("/api/me", authMiddleware, async (req, res) => {
  return res.json({ user: { id: req.user.userId, nome: req.user.nome } });
});

app.get("/api/dashboard", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.userId;
    const year = Number(req.query.year);
    const month = Number(req.query.month);

    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ error: "Ano ou mês inválidos." });
    }

    const [summaryRows] = await pool.execute(
      `SELECT
        COALESCE(SUM(CASE WHEN tipo = 'SALARIO' THEN valor ELSE 0 END), 0) AS salary,
        COALESCE(SUM(CASE WHEN tipo = 'EXTRA' THEN valor ELSE 0 END), 0) AS extras,
        COALESCE(SUM(CASE WHEN tipo = 'GASTO_FIXO' THEN valor ELSE 0 END), 0) AS fixedExpenses,
        COALESCE(SUM(CASE WHEN tipo = 'GASTO_SECUNDARIO' THEN valor ELSE 0 END), 0) AS secondaryExpenses
       FROM transacoes
       WHERE usuario_id = ? AND ano = ? AND mes = ?`,
      [userId, year, month]
    );

    const [evolutionRows] = await pool.execute(
      `SELECT
        mes,
        COALESCE(SUM(CASE WHEN tipo IN ('SALARIO','EXTRA') THEN valor ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN tipo IN ('GASTO_FIXO','GASTO_SECUNDARIO') THEN valor ELSE 0 END), 0) AS expense
       FROM transacoes
       WHERE usuario_id = ? AND ano = ?
       GROUP BY mes`,
      [userId, year]
    );

    const evolutionIncome = new Array(12).fill(0);
    const evolutionExpense = new Array(12).fill(0);
    for (const row of evolutionRows) {
      const idx = Number(row.mes) - 1;
      if (idx >= 0 && idx < 12) {
        evolutionIncome[idx] = Number(row.income);
        evolutionExpense[idx] = Number(row.expense);
      }
    }

    const [bucketRows] = await pool.execute(
      `SELECT
        COALESCE(c.bucket, 'Outros') AS bucket,
        COALESCE(SUM(t.valor), 0) AS total
       FROM transacoes t
       LEFT JOIN categorias c ON c.id = t.categoria_id
       WHERE t.usuario_id = ? AND t.ano = ? AND t.mes = ? AND t.tipo IN ('GASTO_FIXO','GASTO_SECUNDARIO')
       GROUP BY COALESCE(c.bucket, 'Outros')`,
      [userId, year, month]
    );

    const buckets = {
      Moradia: 0,
      Contas: 0,
      Transporte: 0,
      Alimentacao: 0,
      Assinaturas: 0,
      Saude: 0,
      Educacao: 0,
      Outros: 0
    };
    for (const row of bucketRows) {
      buckets[row.bucket] = Number(row.total);
    }

    const [detailRows] = await pool.execute(
      `SELECT
        COALESCE(c.bucket, 'Outros') AS bucket,
        COALESCE(c.nome, 'Ajuste manual') AS categoria,
        COALESCE(SUM(t.valor), 0) AS total
       FROM transacoes t
       LEFT JOIN categorias c ON c.id = t.categoria_id
       WHERE t.usuario_id = ? AND t.ano = ? AND t.mes = ? AND t.tipo IN ('GASTO_FIXO','GASTO_SECUNDARIO')
       GROUP BY COALESCE(c.bucket, 'Outros'), COALESCE(c.nome, 'Ajuste manual')`,
      [userId, year, month]
    );

    const paidByBucket = {};
    for (const row of detailRows) {
      if (!paidByBucket[row.bucket]) paidByBucket[row.bucket] = {};
      paidByBucket[row.bucket][row.categoria] = Number(row.total);
    }

    const [cumulativeRows] = await pool.execute(
      `SELECT
        COALESCE(SUM(CASE WHEN tipo IN ('SALARIO','EXTRA') THEN valor ELSE -valor END), 0) AS cumulativeBalance
       FROM transacoes
       WHERE usuario_id = ? AND ano = ? AND mes <= ?`,
      [userId, year, month]
    );

    return res.json({
      monthState: {
        salary: Number(summaryRows[0].salary),
        extras: Number(summaryRows[0].extras),
        fixedExpenses: Number(summaryRows[0].fixedExpenses),
        secondaryExpenses: Number(summaryRows[0].secondaryExpenses),
        buckets,
        paidByBucket
      },
      evolution: {
        income: evolutionIncome,
        expense: evolutionExpense
      },
      cumulativeBalance: Number(cumulativeRows[0].cumulativeBalance)
    });
  } catch (error) {
    return res.status(500).json({ error: "Erro ao carregar dashboard." });
  }
});

app.post("/api/transacoes", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { year, month, tipo, valor, categoriaNome, bucket } = req.body || {};
    const value = Number(valor);

    if (!year || !month || !tipo || !Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ error: "Dados inválidos." });
    }

    const allowed = ["SALARIO", "EXTRA", "GASTO_FIXO", "GASTO_SECUNDARIO"];
    if (!allowed.includes(tipo)) {
      return res.status(400).json({ error: "Tipo de transação inválido." });
    }

    let categoriaId = null;
    if (tipo === "GASTO_FIXO" || tipo === "GASTO_SECUNDARIO") {
      const tipoGasto = tipo === "GASTO_FIXO" ? "FIXO" : "SECUNDARIO";
      const catName = categoriaNome || "Ajuste manual";
      const catBucket = bucket || "Outros";
      categoriaId = await ensureCategory(catName, catBucket, tipoGasto);
    }

    await pool.execute(
      `INSERT INTO transacoes (usuario_id, tipo, categoria_id, valor, ano, mes, data_lancamento)
       VALUES (?, ?, ?, ?, ?, ?, CURDATE())`,
      [userId, tipo, categoriaId, value, year, month]
    );

    return res.json({ message: "Transação registrada." });
  } catch (error) {
    return res.status(500).json({ error: "Erro ao salvar transação." });
  }
});

app.put("/api/transacoes/replace", authMiddleware, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const userId = req.user.userId;
    const { year, month, tipo, valor } = req.body || {};
    const value = Number(valor);

    const allowed = ["SALARIO", "EXTRA", "GASTO_FIXO", "GASTO_SECUNDARIO"];
    if (!year || !month || !allowed.includes(tipo) || !Number.isFinite(value) || value < 0) {
      conn.release();
      return res.status(400).json({ error: "Dados inválidos." });
    }

    await conn.beginTransaction();
    await conn.execute(
      "DELETE FROM transacoes WHERE usuario_id = ? AND ano = ? AND mes = ? AND tipo = ?",
      [userId, year, month, tipo]
    );

    if (value > 0) {
      let categoriaId = null;
      if (tipo === "GASTO_FIXO" || tipo === "GASTO_SECUNDARIO") {
        const tipoGasto = tipo === "GASTO_FIXO" ? "FIXO" : "SECUNDARIO";
        categoriaId = await ensureCategory("Ajuste manual", "Outros", tipoGasto);
      }

      await conn.execute(
        `INSERT INTO transacoes (usuario_id, tipo, categoria_id, valor, ano, mes, data_lancamento)
         VALUES (?, ?, ?, ?, ?, ?, CURDATE())`,
        [userId, tipo, categoriaId, value, year, month]
      );
    }

    await conn.commit();
    conn.release();
    return res.json({ message: "Transação atualizada." });
  } catch (error) {
    await conn.rollback();
    conn.release();
    return res.status(500).json({ error: "Erro ao atualizar transação." });
  }
});

app.get("/", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

app.listen(PORT, async () => {
  try {
    await pool.execute("SELECT 1");
    console.log(`Servidor rodando em http://localhost:${PORT}`);
  } catch (error) {
    console.error("Servidor iniciado, mas sem conexão com MySQL. Verifique o .env.");
    console.error(error.message);
  }
});
