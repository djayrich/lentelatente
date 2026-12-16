# Atualizar fotografias do portfólio

A galeria lê diretamente a pasta pública do Google Drive. A Sofia pode gerir o conteúdo no Drive:

- Cada subpasta da pasta principal cria um separador; o nome da pasta é o nome do separador.
- Renomear, criar ou apagar uma subpasta renomeia, cria ou remove o respetivo separador.
- As fotografias dentro das subpastas aparecem nessa secção, por ordem alfabética.
- As alterações aparecem ao recarregar o portfólio.

## Configuração

1. A pasta principal do Drive deve estar partilhada como **Qualquer pessoa com o link — Leitor**.
2. Cria uma chave de API no Google Cloud e restringe-a à Google Drive API e aos domínios do site e de desenvolvimento local.
3. Coloca a chave e o ID da pasta principal em `drive-config.js`.

A chave e os endereços do Drive ficam visíveis no código e no browser. A pasta também é pública para que o site possa ler as fotografias.
