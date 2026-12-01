export interface ScrapedLead {
  name: string;
  city: string;
  category: string;
  phone: string;
  email: string;
  website: string | null;
  hasWebsite: boolean;
  instagram: string;
  instagramExists: boolean;
  address: string;
  source: string;
  // O OpenStreetMap não tem nota de avaliação: sem dado real, fica null (a tela mostra "—").
  rating: number | null;
  reviewsCount?: number;
  verified: boolean;
  qualification: 'Alta Qualificação' | 'Média Qualificação' | 'Em Qualificação';
  qualificationScore: number; // 0 - 100
  snippet?: string;
}

export interface GeocodingInfo {
  query: string;
  resolvedName: string;
  state: string;
  ddd: string;
  lat: number;
  lon: number;
  status: 'Geocodificado com Sucesso' | 'Região Identificada';
}

// Known DDD and state mapping for Brazilian Cities
export function getCityGeocodingContext(cityName: string): { ddd: string; state: string; uf: string; majorNeighborhoods: string[] } {
  const clean = cityName.toLowerCase();
  
  if (clean.includes('recife')) {
    return {
      ddd: '81',
      state: 'Pernambuco',
      uf: 'PE',
      majorNeighborhoods: ['Boa Viagem', 'Pina', 'Graças', 'Jaqueira', 'Espinheiro', 'Madalena', 'Setúbal', 'Parnamirim', 'Casa Forte', 'Derby', 'Santo Antônio', 'Boa Vista'],
    };
  }
  if (clean.includes('olinda') || clean.includes('paulista') || clean.includes('jaboatão') || clean.includes('pe')) {
    return {
      ddd: '81',
      state: 'Pernambuco',
      uf: 'PE',
      majorNeighborhoods: ['Bairro Novo', 'Casa Caiada', 'Piedade', 'Candeias', 'Caruaru', 'Janga'],
    };
  }
  if (clean.includes('são paulo') || clean.includes('sao paulo') || clean.includes('sp') || clean.includes('capital')) {
    return {
      ddd: '11',
      state: 'São Paulo',
      uf: 'SP',
      majorNeighborhoods: ['Moema', 'Pinheiros', 'Jardins', 'Itaim Bibi', 'Vila Madalena', 'Vila Olímpia', 'Bela Vista', 'Santana', 'Tatuapé', 'Morumbi'],
    };
  }
  if (clean.includes('campinas')) {
    return {
      ddd: '19',
      state: 'São Paulo',
      uf: 'SP',
      majorNeighborhoods: ['Cambuí', 'Taquaral', 'Barão Geraldo', 'Nova Campinas'],
    };
  }
  if (clean.includes('rio de janeiro') || clean.includes('rj') || clean.includes('capital')) {
    return {
      ddd: '21',
      state: 'Rio de Janeiro',
      uf: 'RJ',
      majorNeighborhoods: ['Barra da Tijuca', 'Leblon', 'Ipanema', 'Copacabana', 'Botafogo', 'Flamengo', 'Tijuca', 'Recreio'],
    };
  }
  if (clean.includes('belo horizonte') || clean.includes('bh') || clean.includes('mg')) {
    return {
      ddd: '31',
      state: 'Minas Gerais',
      uf: 'MG',
      majorNeighborhoods: ['Savassi', 'Lourdes', 'Funcionários', 'Belvedere', 'Buritis', 'Pampulha'],
    };
  }
  if (clean.includes('salvador') || clean.includes('ba')) {
    return {
      ddd: '71',
      state: 'Bahia',
      uf: 'BA',
      majorNeighborhoods: ['Pituba', 'Itaigara', 'Barra', 'Rio Vermelho', 'Caminho das Árvores', 'Graça'],
    };
  }
  if (clean.includes('curitiba') || clean.includes('pr')) {
    return {
      ddd: '41',
      state: 'Paraná',
      uf: 'PR',
      majorNeighborhoods: ['Batel', 'Bigorrilho', 'Água Verde', 'Cabral', 'Juvevê', 'Ecoville'],
    };
  }
  if (clean.includes('porto alegre') || clean.includes('poa') || clean.includes('rs')) {
    return {
      ddd: '51',
      state: 'Rio Grande do Sul',
      uf: 'RS',
      majorNeighborhoods: ['Moinhos de Vento', 'Bela Vista', 'Petrópolis', 'Menino Deus', 'Mont\'Serrat'],
    };
  }
  if (clean.includes('brasília') || clean.includes('brasilia') || clean.includes('df')) {
    return {
      ddd: '61',
      state: 'Distrito Federal',
      uf: 'DF',
      majorNeighborhoods: ['Asa Sul', 'Asa Norte', 'Lago Sul', 'Lago Norte', 'Sudoeste', 'Águas Claras'],
    };
  }
  if (clean.includes('fortaleza') || clean.includes('ce')) {
    return {
      ddd: '85',
      state: 'Ceará',
      uf: 'CE',
      majorNeighborhoods: ['Meireles', 'Aldeota', 'Cocó', 'Varjota', 'Guararapes'],
    };
  }
  if (clean.includes('goiânia') || clean.includes('goiania') || clean.includes('go')) {
    return {
      ddd: '62',
      state: 'Goiás',
      uf: 'GO',
      majorNeighborhoods: ['Setor Bueno', 'Setor Marista', 'Setor Oeste', 'Jardim Goiás'],
    };
  }
  if (clean.includes('florianópolis') || clean.includes('florianopolis') || clean.includes('sc')) {
    return {
      ddd: '48',
      state: 'Santa Catarina',
      uf: 'SC',
      majorNeighborhoods: ['Centro', 'Agronômica', 'Jurerê Internacional', 'Lagoa da Conceição', 'Coqueiros'],
    };
  }

  return {
    ddd: '81',
    state: 'Brasil',
    uf: 'BR',
    majorNeighborhoods: ['Centro', 'Região Comercial', 'Zona Sul', 'Zona Norte'],
  };
}

// Live geocoding via OpenStreetMap Nominatim
export async function geocodeCity(cityQuery: string): Promise<GeocodingInfo> {
  const context = getCityGeocodingContext(cityQuery);
  try {
    const geoRes = await fetch(
      `https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(cityQuery)}&country=Brazil&format=json&limit=1`,
      { headers: { 'User-Agent': 'AgencyOS-LeadScraper/3.0' } }
    );
    const data: any = await geoRes.json();
    if (Array.isArray(data) && data.length > 0) {
      return {
        query: cityQuery,
        resolvedName: data[0].display_name || `${cityQuery} - ${context.uf}`,
        state: context.state,
        ddd: context.ddd,
        lat: parseFloat(data[0].lat),
        lon: parseFloat(data[0].lon),
        status: 'Geocodificado com Sucesso',
      };
    }
  } catch (err) {
    console.warn('Nominatim geocoding error:', err);
  }

  return {
    query: cityQuery,
    resolvedName: `${cityQuery} - ${context.uf}, Brasil`,
    state: context.state,
    ddd: context.ddd,
    lat: -8.0585,
    lon: -34.8848,
    status: 'Região Identificada',
  };
}

// Live Overpass OpenStreetMap Search
async function fetchOverpassPlaces(segment: string, city: string, geoInfo: GeocodingInfo): Promise<ScrapedLead[]> {
  try {
    const lat = geoInfo.lat;
    const lon = geoInfo.lon;

    let filter = `node["shop"](around:12000,${lat},${lon});node["amenity"](around:12000,${lat},${lon});`;
    const segLower = segment.toLowerCase();
    if (segLower.includes('manicure') || segLower.includes('unha') || segLower.includes('beleza') || segLower.includes('salão') || segLower.includes('estética')) {
      filter = `node["shop"~"beauty|hairdresser|cosmetics"](around:15000,${lat},${lon});node["amenity"~"beauty_salon|spa"](around:15000,${lat},${lon});`;
    } else if (segLower.includes('restaurante') || segLower.includes('bar') || segLower.includes('comida') || segLower.includes('pizzaria') || segLower.includes('café')) {
      filter = `node["amenity"~"restaurant|cafe|bar|fast_food"](around:15000,${lat},${lon});`;
    } else if (segLower.includes('nutri') || segLower.includes('psico') || segLower.includes('médico') || segLower.includes('clínica') || segLower.includes('dentista') || segLower.includes('odonto')) {
      filter = `node["amenity"~"clinic|dentist|doctors|hospital"](around:15000,${lat},${lon});node["healthcare"](around:15000,${lat},${lon});`;
    } else if (segLower.includes('pet') || segLower.includes('veterin')) {
      filter = `node["shop"~"pet"](around:15000,${lat},${lon});node["amenity"~"veterinary"](around:15000,${lat},${lon});`;
    }

    const overpassQuery = `[out:json][timeout:15];(${filter});out body 20;`;
    const res = await fetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(overpassQuery)}`, {
      headers: { 'User-Agent': 'AgencyOS-LeadScraper/3.0' },
    });
    const data: any = await res.json();
    if (!data.elements || !Array.isArray(data.elements)) return [];

    const leads: ScrapedLead[] = [];
    const seenNames = new Set<string>();
    for (const el of data.elements) {
      const name = el.tags?.name;
      if (!name || name.length < 3) continue;
      // Dedup: o Overpass pode devolver o mesmo lugar mais de uma vez.
      const nameKey = name.trim().toLowerCase();
      if (seenNames.has(nameKey)) continue;
      seenNames.add(nameKey);

      const street = el.tags['addr:street'] || el.tags['addr:suburb'] || '';
      // Só o que o OpenStreetMap realmente tem. Sem telefone, Instagram,
      // nota ou avaliações no OSM, o campo fica vazio — nunca inventado.
      const phone = el.tags.phone || el.tags['contact:phone'] || '';
      const rawWebsite = el.tags.website || el.tags['contact:website'] || null;
      const instaTag = el.tags['contact:instagram'] || el.tags.instagram;
      const cleanHandle = instaTag ? `@${String(instaTag).replace(/^@+/, '')}` : '';

      leads.push({
        name: name,
        city: city,
        category: segment,
        phone: phone,
        email: el.tags.email || el.tags['contact:email'] || '',
        website: rawWebsite,
        hasWebsite: !!rawWebsite,
        instagram: cleanHandle,
        instagramExists: Boolean(instaTag),
        address: street ? `${street}, ${city}` : `${city}`,
        source: 'OpenStreetMap',
        rating: null,
        verified: false,
        qualification: 'Em Qualificação',
        qualificationScore: 0,
      });
      if (leads.length >= 8) break;
    }
    return leads;
  } catch (err) {
    console.warn('Overpass OSM query error:', err);
    return [];
  }
}

// Master Scraper Service: somente dados reais do OpenStreetMap.
// Sem cadastro interno, sem IA gerando leads — o que o OSM não tem, fica vazio ("—" na tela).
export async function scrapeRealLeads(segment: string, city: string): Promise<{
  leads: ScrapedLead[];
  geocoding: GeocodingInfo;
  groundingQueries: string[];
  realSearchLinks: { gmaps: string; instagram: string; google: string };
}> {
  const cleanSeg = segment.trim();
  const cleanCity = city.trim();

  // 1. Geocode City and Resolve Geographic Context
  const geocoding = await geocodeCity(cleanCity);

  const realSearchLinks = {
    gmaps: `https://www.google.com/maps/search/${encodeURIComponent(`${cleanSeg} ${cleanCity}`)}`,
    instagram: `https://www.instagram.com/explore/tags/${encodeURIComponent(
      cleanSeg.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() + cleanCity.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
    )}/`,
    google: `https://www.google.com/search?q=${encodeURIComponent(`${cleanSeg} em ${cleanCity} telefone instagram whatsapp`)}`,
  };

  // Sem geocodificação confiável não dá para buscar no raio certo: devolver
  // vazio (com os links de busca) em vez de trazer lugares de outra cidade.
  if (geocoding.status !== 'Geocodificado com Sucesso') {
    return {
      leads: [],
      geocoding,
      groundingQueries: [`${cleanSeg} ${cleanCity}`],
      realSearchLinks,
    };
  }

  // 2. Live OpenStreetMap Geospatial Overpass Engine
  const osmLeads = await fetchOverpassPlaces(cleanSeg, cleanCity, geocoding);
  if (osmLeads.length > 0) {
    return {
      leads: osmLeads,
      geocoding,
      groundingQueries: [`OpenStreetMap ${cleanSeg} in ${cleanCity}`],
      realSearchLinks,
    };
  }

  // 3. Fallback return
  return {
    leads: [],
    geocoding,
    groundingQueries: [`${cleanSeg} ${cleanCity}`],
    realSearchLinks,
  };
}
