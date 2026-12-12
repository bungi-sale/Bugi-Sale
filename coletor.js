const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

const LIMITE_POR_CATEGORIA = 45;
const PAGINAS_POR_KEYWORD = 2;
const MAX_REVALIDACOES_POR_RODADA = 40;
const FALHAS_PARA_REMOVER = 3;

const CATEGORIAS = [
  {
    nome: "Casa & Cozinha",
    keywords: ["panela", "pote hermetico", "escorredor louca", "fritadeira", "porta tempero", "prateleira banheiro", "sapateira"],
    excluir: ["capinha", "pelicula", "maquiagem", "tenis", "racao"]
  },
  {
    nome: "Eletrônicos",
    keywords: ["fone bluetooth", "caixa de som", "smartwatch", "mouse sem fio", "teclado mecanico"],
    excluir: ["capinha", "pelicula", "adesivo", "roupa"]
  },
  {
    nome: "Beleza",
    keywords: ["maquiagem", "batom", "perfume", "hidratante facial", "pincel maquiagem"],
    excluir: ["maleta vazia", "parede", "banheiro", "sapateira"]
  },
  {
    nome: "Moda",
    keywords: ["bolsa feminina", "mochila", "vestido", "camiseta", "calca jeans"],
    excluir: ["ferramenta", "maquiagem", "cobertor", "guarda roupa", "cachorro", "gato"]
  },
  {
    nome: "Calçados",
    keywords: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha"],
    excluir: ["palmilha", "cadarco", "sapateira", "prateleira"]
  },
  {
    nome: "Celulares & Acessórios",
    keywords: ["carregador celular", "cabo usb", "power bank", "capinha celular", "pelicula vidro"],
    excluir: ["cadeira", "shampoo", "banheiro", "sapateira"]
  },
  {
    nome: "Fitness & Saúde",
    keywords: ["garrafa termica", "creatina", "elastico treino", "tapete yoga", "halter"],
    excluir: ["bebe", "cachorro", "gato"]
  },
  {
    nome: "Papelaria & Escritório",
    keywords: ["caderno", "caneta", "marca texto", "suporte notebook", "fichario"],
    excluir: ["shampoo", "banheiro", "sapateira", "guarda roupa", "cobertor", "celular", "tomada", "geladeira"]
  },
  {
    nome: "Pet Shop",
    keywords: ["coleira cachorro", "arranhador gato", "comedouro pet", "caminha pet", "brinquedo cachorro"],
    excluir: ["bebe", "infantil"]
  },
  {
    nome: "Automotivo",
    keywords: ["suporte veicular", "aspirador carro", "cera automotiva", "pano microfibra", "lampada led carro"],
    excluir: ["controle remoto", "brinquedo"]
  }
];

const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const normalizar = (txt) => (txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function temPalavraProibida(nomeProduto, cat) {
  const titulo = normalizar(nomeProduto);
  return (cat.excluir || []).some(p => titulo.includes(normalizar(p)));
}

async function chamarGraphQL(query) {
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ query });
  const signature = crypto
    .createHash('sha256')
    .update(`${APP_ID}${timestamp}${payload}${SECRET}`)
    .digest('hex');

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `SHA256 Credential=${APP_ID}, Timestamp=${timestamp}, Signature=${signature}`
    },
    body: payload
  });

  const rawText = await res.text();
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

async function verificarDisponibilidade(itemAntigo) {
  const idLimpo = String(itemAntigo.itemId).replace(/[^0-9]/g, '');
  if (!idLimpo) return itemAntigo;

  const query = `
    query {
      productOfferV2(itemId: ${idLimpo}, limit: 1, subIds: ["site-vitrine"]) {
        nodes {
          itemId
          productName
          priceMin
          priceDiscountRate
          imageUrl
          offerLink
          productCatIds
        }
      }
    }
  `;

  const json = await chamarGraphQL(query);
  if (!json || json.errors) {
    return { ...itemAntigo, lastChecked: Date.now() };
  }

  const encontrado = json?.data?.productOfferV2?.nodes?.[0];
  if (!encontrado) {
    const falhas = (itemAntigo.falhasVerificacao || 0) + 1;
    if (falhas >= FALHAS_PARA_REMOVER) {
      return null;
    }
    return {
      ...itemAntigo,
      falhasVerificacao: falhas,
      lastChecked: Date.now()
    };
  }

  return {
    ...encontrado,
    category: itemAntigo.category,
    falhasVerificacao: 0,
    lastChecked: Date.now()
  };
}

async function buscarCategoria(cat, jaNaCategoria) {
  const coletados = [];
  const idsVistos = new Set(jaNaCategoria);

  for (const kw of cat.keywords) {
    if (idsVistos.size >= LIMITE_POR_CATEGORIA) break;

    for (let page = 1; page <= PAGINAS_POR_KEYWORD; page++) {
      if (idsVistos.size >= LIMITE_POR_CATEGORIA) break;

      const query = `
        query {
          productOfferV2(keyword: "${kw}", listType: 0, sortType: 1, limit: 50, page: ${page}, subIds: ["site-vitrine"]) {
            nodes {
              itemId
              productName
              priceMin
              priceDiscountRate
              imageUrl
              offerLink
              productCatIds
            }
          }
        }
      `;

      const json = await chamarGraphQL(query);
      if (json?.errors) {
        console.log(`${cat.nome} [${kw} pág ${page}] ERRO API:`, JSON.stringify(json.errors));
        break;
      }

      const nodes = json?.data?.productOfferV2?.nodes || [];
      for (const item of nodes) {
        const id = String(item.itemId);
        if (idsVistos.has(id)) continue;
        if (temPalavraProibida(item.productName, cat)) continue;

        idsVistos.add(id);
        coletados.push({
          ...item,
          category: cat.nome,
          falhasVerificacao: 0,
          lastChecked: Date.now()
        });

        if (idsVistos.size >= LIMITE_POR_CATEGORIA) break;
      }

      await esperar(650);
      if (nodes.length < 50) break;
    }
  }

  console.log(`${cat.nome}: +${coletados.length} novos (total na categoria: ${idsVistos.size})`);
  return coletados;
}

function carregarExistentes() {
  try {
    if (!fs.existsSync('./produtos.json')) return [];
    const antigo = JSON.parse(fs.readFileSync('./produtos.json', 'utf8'));
    return Array.isArray(antigo) ? antigo : (antigo.items || []);
  } catch {
    return [];
  }
}

async function main() {
  if (!APP_ID || !SECRET) {
    console.error("ERRO: SHOPEE_APP_ID ou SHOPEE_SECRET vazios!");
    process.exit(1);
  }

  const existentes = carregarExistentes().sort((a, b) => (a.lastChecked || 0) - (b.lastChecked || 0));
  const mapaPorId = new Map();
  let removidos = 0;

  for (let i = 0; i < existentes.length; i++) {
    const item = existentes[i];
    if (i < MAX_REVALIDACOES_POR_RODADA) {
      const atualizado = await verificarDisponibilidade(item);
      if (atualizado) {
        mapaPorId.set(String(atualizado.itemId), atualizado);
      } else {
        removidos++;
      }
      await esperar(350);
    } else {
      mapaPorId.set(String(item.itemId), item);
    }
  }

  for (const cat of CATEGORIAS) {
    const idsCategoria = [];
    for (const item of mapaPorId.values()) {
      if (item.category === cat.nome) {
        idsCategoria.push(String(item.itemId));
      }
    }

    if (idsCategoria.length < LIMITE_POR_CATEGORIA) {
      const novos = await buscarCategoria(cat, idsCategoria);
      for (const item of novos) {
        if (!mapaPorId.has(String(item.itemId))) {
          mapaPorId.set(String(item.itemId), item);
        }
      }
    }
  }

  const porCategoria = {};
  for (const item of mapaPorId.values()) {
    porCategoria[item.category] = porCategoria[item.category] || [];
    if (porCategoria[item.category].length < LIMITE_POR_CATEGORIA) {
      porCategoria[item.category].push(item);
    }
  }

  const todosProdutos = Object.values(porCategoria).flat();
  const saida = {
    updatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }),
    items: todosProdutos
  };

  fs.writeFileSync('./produtos.json', JSON.stringify(saida, null, 2));
  console.log(`Anteriores: ${existentes.length} | Removidos (3 falhas): ${removidos} | Total salvo: ${todosProdutos.length}`);
}

main();
