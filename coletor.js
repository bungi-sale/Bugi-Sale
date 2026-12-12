const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

const LIMITE_POR_CATEGORIA = 45;
const MAX_REVALIDACOES_POR_RODADA = 40;
const FALHAS_PARA_REMOVER = 3;

const CATEGORIAS = [
  {
    nome: "Casa & Cozinha",
    keywords: ["panela", "pote hermetico", "escorredor louca", "fritadeira", "porta tempero", "prateleira banheiro", "sapateira"],
    incluir: ["cozinha", "panela", "pote", "talher", "fritadeira", "air fryer", "liquidificador", "copo", "prato", "escorredor", "utensilio", "forma", "jarra", "tempero", "shampoo", "banheiro", "sapateira", "guarda roupa", "cobertor"],
    excluir: ["capinha", "pelicula", "maquiagem", "tenis"]
  },
  {
    nome: "Eletrônicos",
    keywords: ["fone bluetooth", "caixa de som", "smartwatch", "mouse sem fio", "teclado mecanico"],
    incluir: ["fone", "headset", "caixa de som", "smartwatch", "relogio inteligente", "teclado", "mouse", "microfone", "bluetooth", "tws", "lampada", "camera"],
    excluir: ["capinha", "pelicula", "adesivo"]
  },
  {
    nome: "Beleza",
    keywords: ["maquiagem", "batom", "perfume", "hidratante facial", "pincel maquiagem"],
    incluir: ["batom", "base", "rimel", "mascara", "sombra", "blush", "pincel", "serum", "hidratante", "perfume", "gloss", "maquiagem", "skincare", "protetor solar", "oleo capilar", "esponja"],
    excluir: ["maleta vazia", "parede", "banheiro"]
  },
  {
    nome: "Moda",
    keywords: ["bolsa feminina", "mochila", "vestido", "camiseta", "calca jeans"],
    incluir: ["bolsa", "mochila", "carteira", "vestido", "blusa", "calca", "jaqueta", "camiseta", "short", "saia", "conjunto"],
    excluir: ["ferramenta", "maquiagem", "cobertor", "guarda roupa"]
  },
  {
    nome: "Calçados",
    keywords: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha"],
    incluir: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha", "sapatilha", "sapato", "papete", "tamanco", "calcado"],
    excluir: ["palmilha", "cadarco", "sapateira", "prateleira"]
  },
  {
    nome: "Celulares & Acessórios",
    keywords: ["carregador celular", "cabo usb", "power bank", "capinha celular", "pelicula vidro"],
    incluir: ["carregador", "cabo", "usb", "type c", "tipo c", "capinha", "pelicula", "power bank", "suporte celular", "iphone", "samsung", "xiaomi"],
    excluir: ["cadeira", "shampoo", "banheiro"]
  },
  {
    nome: "Fitness & Saúde",
    keywords: ["garrafa termica", "creatina", "elastico treino", "tapete yoga", "halter"],
    incluir: ["garrafa", "squeeze", "elastico", "halter", "tapete yoga", "yoga", "creatina", "whey", "corda pular", "academia", "treino", "massageador"],
    excluir: ["bebe"]
  },
  {
    nome: "Papelaria & Escritório",
    keywords: ["caderno", "caneta", "marca texto", "suporte notebook", "fichario"],
    incluir: ["caneta", "caderno", "agenda", "suporte notebook", "notebook", "luminaria mesa", "fichario", "marca texto", "lapis", "planner", "escritorio", "estojo", "post it", "papelaria"],
    excluir: ["shampoo", "banheiro", "sapateira", "guarda roupa", "cobertor", "celular", "tomada", "geladeira"]
  },
  {
    nome: "Pet Shop",
    keywords: ["coleira cachorro", "arranhador gato", "comedouro pet", "caminha pet", "brinquedo cachorro"],
    incluir: ["pet", "cachorro", "gato", "caes", "coleira", "guia", "comedouro", "bebedouro", "arranhador", "caminha", "racao", "tapete higienico"],
    excluir: []
  },
  {
    nome: "Automotivo",
    keywords: ["suporte veicular", "aspirador carro", "cera automotiva", "pano microfibra", "lampada led carro"],
    incluir: ["carro", "automotivo", "moto", "aspirador", "veicular", "cera", "microfibra", "painel", "pneu", "parabrisa"],
    excluir: ["controle remoto"]
  }
];

const esperar = (ms) => new Promise(r => setTimeout(r, ms));
const normalizar = (txt) => (txt || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function classificarProduto(nomeProduto, categoriaPreferida) {
  const titulo = normalizar(nomeProduto);
  const listaOrdenada = categoriaPreferida
    ? [CATEGORIAS.find(c => c.nome === categoriaPreferida), ...CATEGORIAS.filter(c => c.nome !== categoriaPreferida)].filter(Boolean)
    : CATEGORIAS;

  for (const cat of listaOrdenada) {
    const temProibida = (cat.excluir || []).some(p => titulo.includes(normalizar(p)));
    if (temProibida) continue;
    const temObrigatoria = (cat.incluir || []).some(p => titulo.includes(normalizar(p)));
    if (temObrigatoria) return cat.nome;
  }
  return null;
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

  const novaCat = classificarProduto(encontrado.productName, itemAntigo.category) || itemAntigo.category;
  return {
    ...encontrado,
    category: novaCat,
    falhasVerificacao: 0,
    lastChecked: Date.now()
  };
}

async function buscarCategoria(cat) {
  const coletados = [];

  for (const kw of cat.keywords) {
    const query = `
      query {
        productOfferV2(keyword: "${kw}", listType: 1, sortType: 2, limit: 50, page: 1, subIds: ["site-vitrine"]) {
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
      console.log(`${cat.nome} [${kw}] ERRO API:`, JSON.stringify(json.errors));
      continue;
    }

    const nodes = json?.data?.productOfferV2?.nodes || [];
    for (const item of nodes) {
      const catReal = classificarProduto(item.productName, cat.nome);
      if (catReal === cat.nome) {
        coletados.push({
          ...item,
          category: cat.nome,
          falhasVerificacao: 0,
          lastChecked: Date.now()
        });
      }
    }

    await esperar(750);
    if (coletados.length >= LIMITE_POR_CATEGORIA) break;
  }

  console.log(`${cat.nome}: ${coletados.length} produtos validados`);
  return coletados;
}

function carregarExistentes() {
  try {
    if (!fs.existsSync('./produtos.json')) return [];
    const antigo = JSON.parse(fs.readFileSync('./produtos.json', 'utf8'));
    const lista = Array.isArray(antigo) ? antigo : (antigo.items || []);
    return lista.map(item => {
      const catCorrigida = classificarProduto(item.productName, null);
      return catCorrigida ? { ...item, category: catCorrigida } : item;
    });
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
      await esperar(400);
    } else {
      mapaPorId.set(String(item.itemId), item);
    }
  }

  for (const cat of CATEGORIAS) {
    const novos = await buscarCategoria(cat);
    for (const item of novos) {
      if (!mapaPorId.has(String(item.itemId))) {
        mapaPorId.set(String(item.itemId), item);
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
