import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const products = [
  {
    name: "Teclado Mecânico RGB",
    price: 29990, // R$ 299,90
    description:
      "Teclado mecânico com switches azuis, iluminação RGB e layout ABNT2.",
    type: "PERIFÉRICO",
    stock: 25,
  },
  {
    name: "Mouse Gamer 16000 DPI",
    price: 15990, // R$ 159,90
    description:
      "Mouse ergonômico com sensor óptico de alta precisão e 6 botões programáveis.",
    type: "PERIFÉRICO",
    stock: 40,
  },
  {
    name: "Headset 7.1 Surround",
    price: 24900, // R$ 249,00
    description:
      "Headset com isolamento acústico, microfone com cancelamento de ruído e drivers de 50mm.",
    type: "PERIFÉRICO",
    stock: 15,
  },
  {
    name: 'Monitor Gamer 144Hz 24"',
    price: 89900, // R$ 899,00
    description:
      "Monitor IPS Full HD com taxa de atualização de 144Hz e tempo de resposta de 1ms.",
    type: "MONITOR",
    stock: 10,
  },
  {
    name: "Mousepad Extra Grande (90x40cm)",
    price: 7990, // R$ 79,90
    description:
      "Superfície speed com base emborrachada antiderrapante e bordas costuradas.",
    type: "MOUSEPAD",
    stock: 50,
  },
  {
    name: "Cadeira Ergonômica Mesh",
    price: 74900, // R$ 749,00
    description:
      "Cadeira com ajuste de altura, apoio lombar e encosto em tela mesh respirável.",
    type: "CADEIRA",
    stock: 8,
  },
  {
    name: "Webcam Full HD 1080p",
    price: 18990, // R$ 189,90
    description:
      "Webcam com foco automático, microfone estéreo integrado e tampa de privacidade.",
    type: "PERIFÉRICO",
    stock: 30,
  },
  {
    name: "Suporte Articulado para Monitor",
    price: 13990, // R$ 139,90
    description:
      "Braço articulado com pistão a gás para telas de 17 a 32 polegadas com padrão VESA.",
    type: "ACESSÓRIO",
    stock: 20,
  },
  {
    name: "Microfone Condensador USB",
    price: 27990, // R$ 279,90
    description:
      "Microfone cardioide USB com base de mesa compacta, botão mute tátil e captação nítida para streams e reuniões.",
    type: "PERIFÉRICO",
    stock: 18,
  },
  {
    name: "Teclado Sem Fio 75% Low Profile",
    price: 34990, // R$ 349,90
    description:
      "Teclado mecânico compacto 75% em alumínio com conexão Bluetooth/2.4GHz e switches táteis silenciosos.",
    type: "PERIFÉRICO",
    stock: 22,
  },
  {
    name: 'Monitor Ultrawide 29" IPS 75Hz',
    price: 129900, // R$ 1.299,00
    description:
      "Tela ultrawide 21:9 Full HD IPS com fidelidade de cores ideal para produtividade, edição e multitarefas.",
    type: "MONITOR",
    stock: 12,
  },
  {
    name: 'Monitor 27" QHD 165Hz',
    price: 169900, // R$ 1.699,00
    description:
      "Monitor 27 polegadas 2560x1440 QHD com 165Hz, HDR10 e base ergonômica com ajuste de altura e rotação.",
    type: "MONITOR",
    stock: 9,
  },
  {
    name: "Mousepad Control 45x40cm",
    price: 5990, // R$ 59,90
    description:
      "Superfície texturizada de alto controle para precisão em jogos FPS, com base antiderrapante de 4mm.",
    type: "MOUSEPAD",
    stock: 45,
  },
  {
    name: "Mousepad RGB Estendido (80x30cm)",
    price: 11990, // R$ 119,90
    description:
      "Mousepad gamer estendido com borda iluminada em LED RGB personalizável e cabo USB trançado.",
    type: "MOUSEPAD",
    stock: 28,
  },
  {
    name: "Cadeira Gamer Reclinável Preta",
    price: 94900, // R$ 949,00
    description:
      "Cadeira gamer ergonômica com encosto reclinável até 160°, almofadas lombar e cervical e braços 3D.",
    type: "CADEIRA",
    stock: 10,
  },
  {
    name: "Cadeira Presidente Couro Sintético",
    price: 82900, // R$ 829,00
    description:
      "Cadeira executiva acolchoada com revestimento em couro sintético, mecanismo relax e base cromada.",
    type: "CADEIRA",
    stock: 11,
  },
  {
    name: "Lightbar LED para Monitor",
    price: 16990, // R$ 169,90
    description:
      "Barra de luz assimétrica para monitor sem reflexo na tela, com ajuste de brilho e temperatura de cor.",
    type: "ACESSÓRIO",
    stock: 24,
  },
];

async function main() {
  console.log("Iniciando seed de produtos...");

  let createdCount = 0;
  let skippedCount = 0;

  for (const product of products) {
    const existing = await prisma.product.findFirst({
      where: { name: product.name },
      select: { id: true },
    });

    if (existing) {
      skippedCount++;
      continue;
    }

    const createdProduct = await prisma.product.create({
      data: product,
    });
    createdCount++;
    console.log(
      `✓ Produto criado: ${createdProduct.name} (${createdProduct.type}) - R$ ${(createdProduct.price / 100).toFixed(2)}`,
    );
  }

  const total = await prisma.product.count();
  console.log(
    `\nSeed concluído! Criados: ${createdCount}, já existentes: ${skippedCount}, total no banco: ${total}.`,
  );
}

main()
  .catch((e) => {
    console.error("Erro durante o seed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
