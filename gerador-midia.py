import os
import json
import textwrap
import subprocess
import urllib.request
from PIL import Image, ImageDraw, ImageFont, ImageFilter

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
REVIEW_CHAT_ID = os.environ.get("TELEGRAM_REVIEW_CHAT_ID", "").strip() or os.environ.get("TELEGRAM_CHAT_ID", "").strip()

def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)

def save_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

def gerar_copy_gemini(produto):
    preco = f"{float(produto.get('priceMin', 0)):.2f}".replace(".", ",")
    desconto = int(produto.get("priceDiscountRate", 0))
    nome = produto.get("productName", "Produto em Oferta")
    categoria = produto.get("category", "Achadinhos")

    fallback = {
        "hook": "ACHADINHO DA SHOPEE!",
        "legenda": f"🔥 {nome}\n\n💰 Por apenas R$ {preco} ({desconto}% OFF)\n\n👉 Link na bio ou comente QUERO para receber!\n\n#achadinhos #shopee #ofertas"
    }

    if not GEMINI_API_KEY:
        return fallback

    prompt = (
        f"Voce e um especialista em conteudo viral de achadinhos da Shopee no Brasil. "
        f"Para o produto '{nome}' (categoria: {categoria}, preco: R$ {preco}, desconto: {desconto}% OFF), "
        f"responda APENAS em JSON valido com duas chaves: "
        f"'hook' (frase curta de impacto com no maximo 4 palavras em maiusculas para colocar na capa do video, sem emojis) e "
        f"'legenda' (legenda persuasiva estilo UGC para Reels/TikTok com emojis, chamada para comentar LINK ou clicar na bio, e 4 hashtags). "
        f"Nao inclua links na legenda."
    )

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={GEMINI_API_KEY}"
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json"}
    }).encode("utf-8")

    try:
        req = urllib.request.Request(url, data=payload, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            res_data = json.loads(resp.read().decode("utf-8"))
            texto = res_data["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(texto)
            if "hook" in parsed and "legenda" in parsed:
                return parsed
    except Exception as e:
        print("Aviso Gemini (usando copy padrao):", e)

    return fallback

def get_font(size, bold=True):
    candidates = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
    ]
    for path in candidates:
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

def criar_arte(produto, hook, out_path, largura=1080, altura=1350):
    img_prod = Image.open("temp_produto.jpg").convert("RGB")

    # Fundo desfocado estilizado
    bg = img_prod.resize((largura, altura)).filter(ImageFilter.GaussianBlur(35))
    overlay = Image.new("RGBA", (largura, altura), (20, 20, 25, 165))
    canvas = Image.alpha_composite(bg.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(canvas)

    # Faixa superior laranja Shopee
    draw.rectangle([0, 0, largura, 130], fill=(238, 77, 45))
    f_hook = get_font(46, bold=True)
    bbox = draw.textbbox((0, 0), hook[:32], font=f_hook)
    tw = bbox[2] - bbox[0]
    draw.text(((largura - tw) / 2, 40), hook[:32], fill=(255, 255, 255), font=f_hook)

    # Cartao branco central com a foto do produto
    card_size = 720 if altura == 1350 else 780
    card_x = (largura - card_size) // 2
    card_y = 180 if altura == 1350 else 260
    draw.rounded_rectangle([card_x - 16, card_y - 16, card_x + card_size + 16, card_y + card_size + 16], radius=32, fill=(255, 255, 255))
    prod_resized = img_prod.resize((card_size, card_size), Image.Resampling.LANCZOS)
    canvas.paste(prod_resized, (card_x, card_y))

    # Selo de desconto
    desconto = int(produto.get("priceDiscountRate", 0))
    if desconto > 0:
        badge_txt = f"-{desconto}% OFF"
        f_badge = get_font(38, bold=True)
        draw.rounded_rectangle([card_x + card_size - 230, card_y + 20, card_x + card_size - 10, card_y + 90], radius=16, fill=(255, 233, 122))
        draw.text((card_x + card_size - 212, card_y + 34), badge_txt, fill=(208, 1, 27), font=f_badge)

    # Titulo resumido
    y_texto = card_y + card_size + 45
    f_title = get_font(36, bold=False)
    linhas = textwrap.wrap(produto.get("productName", ""), width=38)[:2]
    for linha in linhas:
        lb = draw.textbbox((0, 0), linha, font=f_title)
        draw.text(((largura - (lb[2] - lb[0])) / 2, y_texto), linha, fill=(245, 245, 245), font=f_title)
        y_texto += 48

    # Caixa de preco em destaque
    preco = f"R$ {float(produto.get('priceMin', 0)):.2f}".replace(".", ",")
    y_preco = y_texto + 20
    draw.rounded_rectangle([180, y_preco, largura - 180, y_preco + 115], radius=24, fill=(238, 77, 45))
    f_preco = get_font(62, bold=True)
    pb = draw.textbbox((0, 0), preco, font=f_preco)
    draw.text(((largura - (pb[2] - pb[0])) / 2, y_preco + 22), preco, fill=(255, 255, 255), font=f_preco)

    # Rodape CTA
    f_cta = get_font(30, bold=True)
    cta_txt = "BUNGI SALE | LINK NA BIO"
    cb = draw.textbbox((0, 0), cta_txt, font=f_cta)
    draw.text(((largura - (cb[2] - cb[0])) / 2, altura - 80), cta_txt, fill=(255, 233, 122), font=f_cta)

    canvas.save(out_path, quality=92)

def criar_video_ffmpeg(img_vertical_path, video_out_path):
    # Gera video vertical 1080x1920 de 7 segundos com zoom suave (Ken Burns)
    cmd = [
        "ffmpeg", "-y",
        "-loop", "1",
        "-i", img_vertical_path,
        "-vf", "scale=2160:3840,zoompan=z='min(zoom+0.0012,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=210:s=1080x1920:fps=30",
        "-c:v", "libx264",
        "-t", "7",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        video_out_path
    ]
    subprocess.run(cmd, check=True)

def enviar_telegram(endpoint, fields, file_field=None, file_path=None):
    boundary = "----BugiSaleBoundary987654321"
    body = bytearray()

    for k, v in fields.items():
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())

    if file_field and file_path and os.path.exists(file_path):
        filename = os.path.basename(file_path)
        body.extend(f"--{boundary}\r\n".encode())
        body.extend(f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'.encode())
        body.extend(b"Content-Type: application/octet-stream\r\n\r\n")
        with open(file_path, "rb") as f:
            body.extend(f.read())
        body.extend(b"\r\n")

    body.extend(f"--{boundary}--\r\n".encode())
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{endpoint}"
    req = urllib.request.Request(url, data=bytes(body), headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))

def main():
    if not BOT_TOKEN or not REVIEW_CHAT_ID:
        print("TELEGRAM_BOT_TOKEN ou TELEGRAM_REVIEW_CHAT_ID ausentes.")
        return

    dados = load_json("produtos.json", {"items": []})
    produtos = dados if isinstance(dados, list) else dados.get("items", [])
    gerados = set(map(str, load_json("midia-gerados.json", [])))

    candidatos = [
        p for p in produtos
        if str(p.get("itemId")) not in gerados and p.get("imageUrl") and p.get("offerLink")
    ]
    candidatos.sort(key=lambda x: float(x.get("priceDiscountRate", 0)), reverse=True)

    if not candidatos:
        print("Nenhum produto inedito disponivel para gerar midia.")
        return

    produto = candidatos[0]
    item_id = str(produto["itemId"])
    print(f"Gerando midia para: {produto['productName']}")

    urllib.request.urlretrieve(produto["imageUrl"], "temp_produto.jpg")
    copy = gerar_copy_gemini(produto)

    criar_arte(produto, copy["hook"], "post_estatico.jpg", 1080, 1350)
    criar_arte(produto, copy["hook"], "frame_vertical.jpg", 1080, 1920)
    criar_video_ffmpeg("frame_vertical.jpg", "video_reels.mp4")

    # 1. Envia Post Estatico para revisao
    enviar_telegram("sendPhoto", {
        "chat_id": REVIEW_CHAT_ID,
        "caption": f"🖼️ POST ESTATICO PARA REVISAO\n\n{copy['legenda']}\n\n🔗 Link Afiliado:\n{produto['offerLink']}"
    }, "photo", "post_estatico.jpg")

    # 2. Envia Video 9:16 para revisao
    enviar_telegram("sendVideo", {
        "chat_id": REVIEW_CHAT_ID,
        "caption": f"🎬 VIDEO REELS/TIKTOK (9:16) PARA REVISAO\n\n{copy['legenda']}\n\n🔗 Link Afiliado:\n{produto['offerLink']}"
    }, "video", "video_reels.mp4")

    gerados.add(item_id)
    save_json("midia-gerados.json", list(gerados)[-1000:])
    print("Post estatico e video enviados com sucesso para revisao!")

if __name__ == "__main__":
    main()
