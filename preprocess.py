import os
import csv
import json

def detect_delimiter_and_headers(file_path):
    """
    Reads the first few lines of a CSV to detect the delimiter and map headers.
    """
    with open(file_path, mode='r', encoding='utf-8', errors='ignore') as f:
        first_line = f.readline()
        # Simple auto-detect based on occurrences
        delimiter = ';' if first_line.count(';') > first_line.count(',') else ','
        
        # Reset and read header
        f.seek(0)
        reader = csv.reader(f, delimiter=delimiter)
        try:
            raw_header = next(reader)
            header = [h.strip().lower() for h in raw_header]
            num_cols = len(raw_header)
        except Exception:
            return delimiter, 0, 1, None
        
        # Default indexes
        quote_idx = 0
        author_idx = 1
        genre_idx = 2 if num_cols >= 3 else None
        
        # Look for headers dynamically by column names
        for idx, col in enumerate(header):
            if 'quote' in col:
                quote_idx = idx
            elif 'author' in col:
                author_idx = idx
            elif 'genre' in col or 'category' in col:
                genre_idx = idx
                
        return delimiter, quote_idx, author_idx, genre_idx

def main():
    output_dir = 'quotes'
    if not os.path.exists(output_dir):
        os.makedirs(output_dir)
        
    # Find all CSV files in current folder
    csv_files = [f for f in os.listdir('.') if f.endswith('.csv')]
    
    if not csv_files:
        print("❌ No CSV files found in the current directory.")
        return
        
    print(f"Found CSV files to process: {csv_files}")
    genre_map = {}
    processed_quotes = set() # To prevent duplicate quotes across/within files
    total_parsed = 0
    total_duplicates = 0

    for csv_file in csv_files:
        print(f"\nProcessing '{csv_file}'...")
        delimiter, q_idx, a_idx, g_idx = detect_delimiter_and_headers(csv_file)
        
        # Set base fallback genre from filename
        file_base_genre = os.path.splitext(csv_file)[0].strip().lower().replace(' ', '_').replace('-', '_')
        
        genre_log = f"Column {g_idx}" if g_idx is not None else f"Filename fallback ('{file_base_genre}')"
        print(f"  Detected delimiter: '{delimiter}' | Column indexes -> Quote: {q_idx}, Author: {a_idx}, Genre: {genre_log}")
        
        # Determine the maximum column index we need to read
        required_cols = max(q_idx, a_idx)
        if g_idx is not None:
            required_cols = max(required_cols, g_idx)
            
        file_parsed_count = 0
        with open(csv_file, mode='r', encoding='utf-8', errors='ignore') as f:
            reader = csv.reader(f, delimiter=delimiter)
            try:
                header = next(reader) # Skip header row
            except StopIteration:
                continue
                
            for idx, row in enumerate(reader):
                if len(row) <= required_cols:
                    continue
                
                quote = row[q_idx].strip()
                author = row[a_idx].strip()
                
                # Fetch genre or fall back to file name
                if g_idx is not None:
                    genre = row[g_idx].strip().lower().replace(' ', '_').replace('-', '_')
                else:
                    genre = file_base_genre
                
                if not quote or not genre:
                    continue
                
                # Check for duplicates
                unique_key = (quote.lower().replace('"', '').replace("'", "").strip(), author.lower().strip())
                if unique_key in processed_quotes:
                    total_duplicates += 1
                    continue
                    
                processed_quotes.add(unique_key)
                
                if genre not in genre_map:
                    genre_map[genre] = []
                genre_map[genre].append([quote, author])
                file_parsed_count += 1
                
        print(f"  Successfully parsed {file_parsed_count} unique quotes from '{csv_file}'.")
        total_parsed += file_parsed_count

    print(f"\nTotal unique quotes added: {total_parsed}")
    print(f"Total duplicate quotes filtered: {total_duplicates}")
    print(f"Parsed {len(genre_map)} unique genres.")
    
    # Define default selected categories (uplifting/motivational)
    default_positive = {
        'amazing', 'attitude', 'beauty', 'best', 'change', 'courage', 'design', 
        'dreams', 'equality', 'faith', 'fitness', 'forgiveness', 'freedom', 
        'friendship', 'funny', 'future', 'good', 'great', 'happiness', 'hope', 
        'humor', 'imagination', 'inspirational', 'intelligence', 'knowledge', 
        'leadership', 'learning', 'life', 'love', 'morning', 'motivational', 
        'movingon', 'nature', 'patience', 'peace', 'positive', 'respect', 
        'smile', 'strength', 'success', 'thankful', 'trust', 'wisdom', 'work',
        'quotes_new' # also default-enable the new quotes file!
    }
    
    genres_meta = []
    
    for genre, items in genre_map.items():
        genre_file_path = os.path.join(output_dir, f"{genre}.json")
        with open(genre_file_path, 'w', encoding='utf-8') as gf:
            json.dump(items, gf, separators=(',', ':'))
            
        genres_meta.append({
            'id': genre,
            'name': genre.capitalize().replace('_', ' '),
            'count': len(items),
            'defaultActive': genre in default_positive
        })
        
    genres_meta.sort(key=lambda x: x['id'])
    
    with open(os.path.join(output_dir, 'genres_meta.json'), 'w', encoding='utf-8') as mf:
        json.dump(genres_meta, mf, indent=2)
        
    print(f"\nProcessing complete! Generated {len(genres_meta)} JSON files inside '{output_dir}/'.")

if __name__ == '__main__':
    main()
