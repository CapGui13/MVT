#!/usr/bin/env python3
"""Conversion stricte DUP/PBN/DLM vers PBN calculé. Aucune donne partielle publiée."""
from dataclasses import dataclass
import re
from pathlib import Path

RANKS = "AKQJT98765432"
SEATS = "NESW"
SUITS = "SHDC"
VULS = ["None","NS","EW","All","NS","EW","All","None","EW","All","None","NS","All","None","NS","EW"]

@dataclass(frozen=True)
class Board:
    number: int
    deal: str
    dealer: str
    vul: str

def valid_deal(raw):
    match = re.fullmatch(r"([NESW]):\s*(.+)", raw.strip().upper())
    if not match:
        raise ValueError("Format Deal invalide")
    hands = match.group(2).split()
    if len(hands) != 4:
        raise ValueError("Quatre mains requises")
    cards = set()
    normalized = []
    for hand in hands:
        suits = hand.split(".")
        if len(suits) != 4:
            raise ValueError("Quatre couleurs requises")
        suits = ["" if s == "-" else s for s in suits]
        if sum(map(len, suits)) != 13:
            raise ValueError("Treize cartes par main requises")
        for suit, ranks in zip(SUITS, suits):
            for rank in ranks:
                if rank not in RANKS or (suit,rank) in cards:
                    raise ValueError("Carte invalide ou dupliquée")
                cards.add((suit,rank))
        normalized.append(".".join("".join(r for r in RANKS if r in ranks) for ranks in suits))
    if len(cards) != 52:
        raise ValueError("Jeu incomplet")
    start = SEATS.index(match.group(1))
    rotated = normalized[-start:] + normalized[:-start] if start else normalized
    return "N:" + " ".join(rotated)

def board(number, deal, dealer=None, vul=None):
    if not 1 <= number <= 40:
        raise ValueError("Numéro hors capacité MVT (1 à 40)")
    dealer = dealer.upper() if dealer else SEATS[(number-1)%4]
    if dealer not in list(SEATS):
        raise ValueError("Donneur invalide")
    v = {"-":"None","NONE":"None","LOVE":"None","NS":"NS","EW":"EW","ALL":"All","BOTH":"All"}
    if vul is not None and vul.upper() not in v:
        raise ValueError("Vulnérabilité invalide")
    return Board(number,valid_deal(deal),dealer,VULS[(number-1)%16] if vul is None else v[vul.upper()])

class ResultsOnlyPBN(ValueError):
    """Score export without any card distributions."""


def read_pbn(raw, *, allow_score_exports=False):
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("latin-1")
    # Retirer les commentaires PBN, ne jamais considérer leurs tags comme des donnes.
    text = re.sub(r"\{[^}]*\}", "", text, flags=re.S)
    text = re.sub(r"(?m)^\s*%[^\n]*", "", text)
    tags = re.findall(r'(?m)^\s*\[(Board|Deal|Dealer|Vulnerable)\s+"([^"]*)"\s*\]',text,re.I)
    score_export = allow_score_exports and bool(re.search(r'(?im)^\s*\[(?:TotalScoreTable|ScoreTable)\s+"[^"\n]+"\s*\]', text))
    skipped = 0
    out = []
    current = {}
    def flush():
        nonlocal skipped
        if not current:
            return
        if not {"board","deal"} <= current.keys() or not current["board"].isdigit():
            raise ValueError("Donne PBN incomplète")
        if score_export and not current["deal"]:
            skipped += 1
            return
        out.append(board(int(current["board"]),current["deal"],current.get("dealer"),current.get("vulnerable")))
    for name,value in tags:
        name=name.lower()
        if name=="board" and current:
            flush()
            current={}
        if name in current:
            raise ValueError("Tag PBN répété")
        current[name]=value.strip()
    flush()
    if len(re.findall(r'(?im)^\s*\[Deal\b',text)) != len(out) + skipped:
        raise ValueError("Donne PBN non reconnue")
    if skipped and not out:
        raise ResultsOnlyPBN("PBN de résultats sans distribution")
    return validate_boards(out)

def card_hand(codes):
    return ".".join("".join(RANKS[i%13] for i in sorted(codes) if i//13==suit) for suit in range(4))

class DupBoardCountMismatch(ValueError):
    """The DUP range is explicit but the number of records differs."""
    def __init__(self, actual, first, last):
        self.actual, self.first, self.last = actual, first, last
        super().__init__(
            f"Nombre de donnes DUP incohérent : {actual} présentes, "
            f"{last-first+1} annoncées (n° {first} à {last})"
        )

def read_dup(raw):
    # Dealer4, appendice A4 : enregistrements de 156 octets, BRI(78) + DGE(68) + contrôle(10).
    if not raw or len(raw)%156:
        raise ValueError("Format DUP 156 octets non reconnu")
    records=[raw[i:i+156] for i in range(0,len(raw),156)]
    def number(field):
        field=field.strip(b" \x00")
        if not field:
            return None
        if not field.isdigit():
            raise ValueError("Numérotation DUP invalide")
        return int(field)
    starts={number(r[148:151]) for r in records}-{None,0}
    ends={number(r[153:156]) for r in records}-{None,0}
    if len(starts)>1 or len(ends)>1:
        raise ValueError("Numérotation DUP contradictoire")
    start=next(iter(starts),1)
    if ends and next(iter(ends))!=start+len(records)-1:
        raise DupBoardCountMismatch(len(records), start, next(iter(ends)))
    out=[]
    for idx,record in enumerate(records):
        bri=record[:78]
        if not bri.isdigit():
            raise ValueError("Cartes DUP non numériques")
        codes=[int(bri[i:i+2])-1 for i in range(0,78,2)]
        if len(set(codes))!=39 or not all(0<=c<52 for c in codes):
            raise ValueError("Cartes DUP incohérentes")
        hands=[card_hand(codes[i:i+13]) for i in range(0,39,13)]
        hands.append(card_hand(set(range(52))-set(codes)))
        deal="N:"+" ".join(hands)
        dge=record[78:146]
        if dge.strip(b" \x00"):
            dge_hands=[]
            for pos in range(0,68,17):
                hand=dge[pos:pos+17]
                m=re.fullmatch(rb"\x06([AKQJT98765432]*)\x03([AKQJT98765432]*)\x04([AKQJT98765432]*)\x05([AKQJT98765432]*)",hand)
                if not m:
                    raise ValueError("Contrôle DGE invalide")
                dge_hands.append(".".join(x.decode("ascii") for x in m.groups()))
            if valid_deal("N:"+" ".join(dge_hands))!=valid_deal(deal):
                raise ValueError("BRI et DGE contradictoires")
        out.append(board(start+idx,deal))
    return validate_boards(out)

def validate_boards(boards):
    if not boards or len({b.number for b in boards})!=len(boards):
        raise ValueError("Aucune donne ou numéros répétés")
    return sorted(boards,key=lambda b:b.number)

def read_dlm(raw):
    # Duplimate/WinDup: 26 base-16 letters encode successive pairs of
    # cards in SHDC / AKQ...2 order. The selected board range is explicit.
    # Format reference: https://www.horiyan.net/txt2pbn/DLM-File-Format.pdf
    try:
        text=raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text=raw.decode("latin-1")
    if not re.search(r"(?im)^\s*\[Document\]\s*$",text):
        raise ValueError("En-tête DLM non reconnu")
    def field(name, required=True):
        matches=re.findall(r"(?im)^\s*"+re.escape(name)+r"\s*=\s*(\d+)\s*$",text)
        if len(matches)>1 or (required and not matches):
            raise ValueError("Paramètre DLM manquant ou répété")
        return int(matches[0]) if matches else None
    first,last=field("From board"),field("To board")
    if not 1<=first<=last<=40:
        raise ValueError("Plage DLM hors capacité MVT (1 à 40)")
    if field("Crypto key",False) not in (None,0):
        raise ValueError("DLM chiffré non pris en charge")
    entries={}
    duplicates={}
    for line in text.splitlines():
        m=re.fullmatch(r"\s*(Board|Duplicates)\s+(\d+)\s*=\s*(.*?)\s*",line,re.I)
        if not m:
            continue
        number=int(m[2])
        if not first<=number<=last:
            continue
        dest=entries if m[1].lower()=="board" else duplicates
        if number in dest:
            raise ValueError("Donne ou compteur DLM répété")
        dest[number]=m[3]
    out=[]
    for number in range(first,last+1):
        m=re.fullmatch(r"([a-p]{26})(\d{3})",entries.get(number,""))
        if not m or not re.fullmatch(r"\d+",duplicates.get(number,"")):
            raise ValueError("Donne DLM incomplète ou illisible")
        hands=[[] for _ in SEATS]
        checksum=number^int(duplicates[number])
        for i,char in enumerate(m[1]):
            value=ord(char)-ord("a")
            checksum^=value+1
            hands[value//4].append(2*i)
            hands[value%4].append(2*i+1)
        if checksum!=int(m[2]):
            raise ValueError("Checksum de donne DLM invalide")
        out.append(board(number,"N:"+" ".join(card_hand(h) for h in hands)))
    return validate_boards(out)

def read_boards(name, raw, *, allow_score_exports=False):
    suffix=Path(name).suffix.lower()
    if suffix==".pbn":
        return read_pbn(raw, allow_score_exports=allow_score_exports)
    if suffix==".dup":
        return read_dup(raw)
    if suffix==".dlm":
        return read_dlm(raw)
    raise ValueError("Format non pris en charge")

def enrich(boards):
    # DDS natif, calcul local : aucune donne envoyée à une API externe.
    from endplay.dds import calc_dd_table, par
    from endplay.types import Deal, Player, Denom, Vul, Penalty
    players=dict(zip(SEATS,[Player.north,Player.east,Player.south,Player.west]))
    denoms=dict(zip(["NT","S","H","D","C"],[Denom.nt,Denom.spades,Denom.hearts,Denom.diamonds,Denom.clubs]))
    vulmap={"None":Vul.none,"NS":Vul.ns,"EW":Vul.ew,"All":Vul.both}
    result=["% PBN 2.1"]
    for b in boards:
        table=calc_dd_table(Deal(b.deal))
        vul=vulmap[b.vul]
        pars=par(table,vul,players[b.dealer])
        contracts=[]
        scores=[]
        for c in pars:
            if c.is_passout():
                continue
            seat=next(k for k,v in players.items() if v==c.declarer)
            side="NS" if seat in "NS" else "EW"
            dn=next(k for k,v in denoms.items() if v==c.denom)
            penalty="XX" if c.penalty==Penalty.redoubled else "X" if c.penalty==Penalty.doubled else ""
            tricks="=" if c.result==0 else f"{c.result:+d}"
            contracts.append(f"{side} {c.level}{'N' if dn=='NT' else dn}{penalty}{tricks}")
            scores.append((side,int(c.score(vul))))
        if not contracts:
            if pars.score!=0:
                raise ValueError("PAR DDS absent")
            score="NS 0"
            contracts=["Pass"]
        else:
            ns_scores={n if s=="NS" else -n for s,n in scores}
            if len(ns_scores)!=1 or next(iter(ns_scores))!=int(pars.score):
                raise ValueError("Scores PAR incohérents")
            score=f"{scores[0][0]} {scores[0][1]}"
        rows=[]
        for seat,player in players.items():
            for dn,denom in denoms.items():
                tricks=int(table[denom,player])
                if not 0<=tricks<=13:
                    raise ValueError("Table DDS invalide")
                rows.append(f"{seat} {dn} {tricks}")
        result += ["",f'[Board "{b.number}"]',f'[Dealer "{b.dealer}"]',f'[Vulnerable "{b.vul}"]',
                   f'[Deal "{b.deal}"]',f'[OptimumScore "{score}"]',
                   f'[ParContract "{"; ".join(dict.fromkeys(contracts))}"]',
                   r'[OptimumResultTable "Declarer;Denomination\2R;Result\2R"]',*rows]
    return "\n".join(result)+"\n"
