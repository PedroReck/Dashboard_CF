# Dashboard Financeiro (MVP)

Projeto de dashboard financeiro com:
- frontend estático em HTML/CSS/JS
- backend em Node.js + Express
- autenticação com JWT
- banco MySQL

## Estrutura

```text
.
├─ backend/
│  └─ server.js
├─ public/
│  ├─ index.html
│  ├─ login.html
│  ├─ cadastro.html
│  ├─ script.js
│  └─ style.css
├─ .env.example
├─ package.json
└─ package-lock.json
```

## Como rodar

1. Instale dependências:

```bash
npm install
```

2. Configure variáveis de ambiente:
- copie `.env.example` para `.env`
- ajuste os dados do MySQL e `JWT_SECRET`

3. Inicie o servidor:

```bash
npm run dev
```

4. Acesse no navegador:
- `http://localhost:3000`
