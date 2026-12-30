# TwoFit: como colocar no ar
1. Crie um projeto gratuito em supabase.com.
2. No SQL Editor, cole e execute todo o `schema.sql` (uma única vez).
3. Copie a URL e a chave pública (anon) para `config.js`. Nunca use a chave service_role.
4. Em Authentication, mantenha a confirmação de e-mail ligada, exija senha de 8+ caracteres e informe o endereço do site em URL Configuration.
5. Coloque uma foto de academia em `img/hero.jpg`.
6. Teste localmente com `npx serve` dentro da pasta. Para publicar, use Netlify, Vercel ou outra hospedagem estática.

Produtos, preços, estoque, cupons e status dos pedidos: por enquanto, edite no Table Editor do Supabase.
Os produtos, marcas e avaliações iniciais são fictícios; substitua antes de vender.

Cupom de teste: BEMVINDO10

Próximas etapas: painel administrativo (admin.html), envio de imagens, carrinho salvo no banco e gateway de pagamento.
