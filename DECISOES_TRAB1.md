# Decisões do Trabalho 1 (Sistema de Empréstimo)
**Matheus Batista e Jonas Vasconcelos**

---

## Decisão 1 — Reversível

**Persistência em `data/db.json`**

| | |
|---|---|
| Custo de mudança | Médio |
| Impacto no usuário | Baixo |

**Por que é reversível:** a API não vaza detalhes de persistência. Trocar o banco logal por um banco exige criar uma normalização dos dados e um script de migração, mas nenhuma rota precisa mudar.

---

## Decisão 2 — Não reversível (política)

**Bloquear empréstimos de alunos com devolução atrasada**
| | |
|---|---|
| Custo de mudança | Alto |
| Impacto no usuário | Alto |

**Por que não é reversível:** é uma política, não só código. Revertê-la exige consenso com quem define as regras do laboratório. Além disso, o banco atual não registra quem autorizou o quê — qualquer exceção seria invisível no histórico.
