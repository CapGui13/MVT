"""Independent native DDS oracle for the synthetic WASM scores."""
import json,sys
from endplay.types import Deal, Player, Denom
from endplay.dds import solve_board
from endplay import _dds
_dds.SetMaxThreads(1)
rows=json.load(open(sys.argv[1]))
for i,r in enumerate(rows):
    d=Deal(r['deal'],first=Player(('NESW'.index(r['declarer'])+1)%4),trump=Denom(['S','H','D','C','NT'].index(r['denom'])))
    expect={ 'SHDC'[c.suit]+'23456789TJQKA'[c.rank.value.bit_length()-3]:v for c,v in solve_board(d) }
    assert len(expect)==13,(i,expect)
    assert expect=={x['card']:x['score'] for x in r['cards']},(i,expect,r['cards'])
print(f'PASS native DDS: {len(rows)} positions, {len(rows)*13} physical opening leads exact.')
