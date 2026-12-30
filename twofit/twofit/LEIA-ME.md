# TwoFit

## Abrir
Extraia o zip e abra a pasta com o Live Server (index.html). O config.js já está preenchido.

## Supabase
- Se você já executou o schema.sql, NÃO execute de novo. Se ainda não, execute uma única vez no SQL Editor.
- Authentication > URL Configuration: Site URL http://127.0.0.1:5500/twofit/index.html e Redirect URL http://127.0.0.1:5500/**
- Para testes, desative "Confirm email" em Authentication > Sign In / Providers.

## Antes de vender
- Configure SMTP (Brevo ou Resend) e religue a confirmação de e-mail.
- Troque produtos de demonstração, avaliações, CNPJ e endereço fictícios; escreva as políticas.
- Ao publicar, atualize os endereços no Supabase e não envie schema.sql nem este arquivo.

## Ainda não incluído
Painel administrativo, envio de imagens, carrinho salvo no banco e pagamento.
Por enquanto, gerencie produtos e pedidos no Table Editor.
