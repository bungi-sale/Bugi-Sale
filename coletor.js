const crypto = require('crypto');
const fs = require('fs');

const APP_ID = (process.env.SHOPEE_APP_ID || '').trim();
const SECRET = (process.env.SHOPEE_SECRET || '').trim();
const host = ['open-api', 'affiliate', 'shopee', 'com', 'br'].join('.');
const ENDPOINT = `https://${host}/graphql`;

const LIMITE_POR_CATEGORIA = 55;
const PAGINAS_POR_KEYWORD = 3;
// Sem teto por palavra, a 1a busca (50 itens/pagina) enche os 55 da
// categoria e as outras palavras nunca entram. Foi o que aconteceu em
// 18/12/2026: Beleza virou so lixador e a chapinha triondas nao entrou.
function limitePorKeyword(cat) {
  return Math.max(5, Math.ceil(LIMITE_POR_CATEGORIA / cat.keywords.length));
}

const CATEGORIAS = [
  {
    nome: "Casa & Cozinha",
    keywords: ["kit faca bainha", "faca cozinha bainha", "panela", "pote", "escorredor", "fritadeira", "tempero", "cozinha", "sapateira", "prateleira"],
    // "bainha" puxa faca de caca/pesca/tatica; o kit procurado e de cozinha.
    excluir: ["capinha", "pelicula", "maquiagem", "tenis", "racao", "caca", "pesca", "tatica", "canivete", "facao", "camping", "sobrevivencia", "bainha para", "bainha de couro"]
  },
  {
    nome: "Eletrônicos",
    keywords: ["fone bluetooth", "caixa de som", "smartwatch", "mouse", "teclado", "headset"],
    excluir: ["capinha", "pelicula", "adesivo", "roupa"]
  },
  {
    nome: "Beleza",
    keywords: ["lixador eletrico pes", "chapinha triondas", "ondulador triondas", "maquiagem", "batom", "perfume", "hidratante", "pincel", "skincare"],
    excluir: ["maleta vazia", "sapateira"]
  },
  {
    nome: "Moda",
    keywords: ["bolsa", "mochila", "vestido", "camiseta", "calca", "blusa"],
    excluir: ["ferramenta", "maquiagem", "cachorro", "gato"]
  },
  {
    nome: "Calçados",
    keywords: ["tenis", "sandalia", "chinelo", "bota", "rasteirinha", "sapato"],
    excluir: ["palmilha", "cadarco", "sapateira"]
  },
  {
    nome: "Celulares & Acessórios",
    keywords: ["carregador", "cabo usb", "power bank", "capinha", "pelicula", "suporte celular"],
    excluir: ["cadeira", "shampoo", "sapateira"]
  },
  {
    nome: "Fitness & Saúde",
    keywords: ["garrafa termica 500ml xicaras", "garrafa termica", "creatina", "elastico", "tapete yoga", "halter", "squeeze"],
    excluir: ["bebe", "cachorro", "gato"]
  },
  {
    nome: "Papelaria & Escritório",
    keywords: ["caderno", "caneta", "marca texto", "suporte notebook", "fichario", "estojo"],
    excluir: ["shampoo", "banheiro", "sapateira", "guarda roupa", "cobertor", "geladeira"]
  },
  {
    nome: "Pet Shop",
    keywords: ["coleira", "arranhador", "comedouro", "caminha pet", "cachorro", "gato"],
    excluir: ["bebe"]
  },
  {
    nome: "Automotivo",
    keywords: ["suporte veicular", "aspirador carro", "cera automotiva", "microfibra", "automotivo", "carro"],
    excluir: ["controle remoto"]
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
  if (!rawText) {
    console.log(`Resposta HTTP vazia (status ${res.status})`);
    return null;
  }
  try {
    return JSON.parse(rawText);
  } catch (e) {
    console.log(`JSON invalido (status ${res.status}):`, rawText.slice(0, 200));
    return null;
  }
}

async function buscarCategoria(cat, existentesDaCategoria, idsGlobais) {
  const lista = [];
  const idsCat = new Set();
  const nomesCat = new Set();
  const tetoKeyword = limitePorKeyword(cat);

  for (const kw of cat.keywords) {
    if (lista.length >= LIMITE_POR_CATEGORIA) break;
    let destaKeyword = 0;

    for (let page = 1; page <= PAGINAS_POR_KEYWORD; page++) {
      if (lista.length >= LIMITE_POR_CATEGORIA) break;
      if (destaKeyword >= tetoKeyword) break;

      const query = `
        query {
          productOfferV2(keyword: "${kw}", limit: 50, page: ${page}) {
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
        console.log(`ERRO [${cat.nome} | ${kw} | p${page}]:`, JSON.stringify(json.errors));
        await esperar(1200);
        break;
      }

      const nodes = json?.data?.productOfferV2?.nodes || [];
      console.log(`BUSCA [${cat.nome} | ${kw} | p${page}]: retornou ${nodes.length} itens da API`);

      for (const item of nodes) {
        if (destaKeyword >= tetoKeyword) break;
        const id = String(item.itemId);
        const nome = normalizar(item.productName).trim();
        if (idsCat.has(id) || idsGlobais.has(id)) continue;
        if (nomesCat.has(nome)) continue;
        if (temPalavraProibida(item.productName, cat)) continue;

        idsCat.add(id);
        nomesCat.add(nome);
        idsGlobais.add(id);
        destaKeyword++;
        lista.push({
          ...item,
          category: cat.nome,
          lastChecked: Date.now()
        });

        if (lista.length >= LIMITE_POR_CATEGORIA) break;
      }

      await esperar(550);
      if (nodes.length === 0) break;
    }
  }

  for (const item of existentesDaCategoria) {
    if (lista.length >= LIMITE_POR_CATEGORIA) break;
    const id = String(item.itemId);
    const nome = normalizar(item.productName).trim();
    if (idsCat.has(id) || nomesCat.has(nome)) continue;
    idsCat.add(id);
    nomesCat.add(nome);
    lista.push(item);
  }
  console.log(`RESULTADO ${cat.nome}: ${lista.length} produtos`);
  return lista.slice(0, LIMITE_POR_CATEGORIA);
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
  console.log("INICIANDO COLETOR V6 (sem subIds em productOfferV2 - meta: 55 por categoria)");
  if (!APP_ID || !SECRET) {
    console.error("ERRO: SHOPEE_APP_ID ou SHOPEE_SECRET vazios!");
    process.exit(1);
  }

  const existentes = carregarExistentes();
  console.log(`Itens carregados do produtos.json atual: ${existentes.length}`);

  const idsGlobais = new Set();
  const todosProdutos = [];

  for (const cat of CATEGORIAS) {
    const daCategoria = existentes.filter(i => i.category === cat.nome);
    const preenchida = await buscarCategoria(cat, daCategoria, idsGlobais);
    todosProdutos.push(...preenchida);
  }

  const saida = {
    updatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Cuiaba' }),
    items: todosProdutos
  };

  fs.writeFileSync('./produtos.json', JSON.stringify(saida, null, 2));
  console.log(`FINALIZADO: ${todosProdutos.length} produtos salvos em ${CATEGORIAS.length} categorias.`);
}

main();
