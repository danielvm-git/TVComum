"""Verificações simples para os testes de interface: cada uma imprime ok/FALHOU e o script sai com erro se algo falhar."""
import sys

results = []


def check(name, cond, info=''):
    results.append((name, bool(cond)))
    print(('ok    ' if cond else 'FALHOU') + '  ' + name + ('' if cond else '  -> ' + repr(info)[:300]))


def finish(errs):
    if errs:
        print('erros de página:', errs)
    bad = [n for n, ok in results if not ok]
    print('%d verificações, %d falharam' % (len(results), len(bad)))
    sys.exit(1 if bad or errs else 0)
