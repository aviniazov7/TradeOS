//+------------------------------------------------------------------+
//|                                         TradeOS for MetaTrader 5 |
//|                                                                  |
//|  Sends the trades you closed to your TradeOS journal.            |
//|  It never opens, changes or closes a trade.                      |
//|                                                                  |
//|  This file is yours alone: the key in it adds trades to your     |
//|  journal. Do not send it to anyone. You can switch it off at     |
//|  any time on the TradeOS site.                                   |
//+------------------------------------------------------------------+
#property copyright   "TradeOS"
#property link        "https://tradeoslive.web.app"
#property version     "1.00"
#property description "Sends the trades you closed to your TradeOS journal."
#property description "It never opens, changes or closes a trade."

#define TRADEOS_PROGRAM   "1.0"
#define TRADEOS_ADDRESS   "__TRADEOS_ADDRESS__"
#define TRADEOS_KEY       "__TRADEOS_KEY__"

#define DAY_SECONDS       86400
#define TIMER_SECONDS     2
#define SETTLE_MS         2000     // after a close, so commission and fee are in the record
#define LOOK_MS           15000    // the history is checked this often, also without an event
#define REPORT_MS         3600000  // "still here", when nothing closed
#define TIMEOUT_MS        20000
#define BATCH_POSITIONS   25
#define BATCH_CHARS       120000
#define MAX_DEALS         500
#define NOT_ALLOWED       4014     // the address is not in the terminal's allowed list
#define STOP_PREFIX       "TradeOS_SL_"

//--- the history is read from this broker time on; known once TradeOS answered
datetime g_from=0;
bool     g_started=false;
//--- closing deals that TradeOS has, sorted
long     g_sent[];
//--- closing deals on their way: position, time, deal, kind
long     g_exits[][4];
int      g_exits_total=0;
//--- positions on their way: time of the last close, position
long     g_queue[][2];
int      g_queue_total=0;
int      g_queue_at=0;
//--- times in milliseconds since the computer started
ulong    g_look_at=0;
ulong    g_quiet_at=0;
ulong    g_report_at=0;
ulong    g_wait_until=0;
int      g_failures=0;
int      g_added=0;
string   g_shown="";

//+------------------------------------------------------------------+
//| Start and stop                                                   |
//+------------------------------------------------------------------+
int OnInit()
  {
   if(MQLInfoInteger(MQL_TESTER)!=0)
     {
      Print("TradeOS works on a chart, not in the Strategy Tester.");
      return(INIT_FAILED);
     }
//--- also runs again after a switch to another account
   g_from=0;
   g_started=false;
   ArrayResize(g_sent,0);
   g_exits_total=0;
   g_queue_total=0;
   g_queue_at=0;
   g_look_at=0;
   g_quiet_at=0;
   g_report_at=0;
   g_wait_until=0;
   g_failures=0;
   g_added=0;
   g_shown="";
   if(!EventSetTimer(TIMER_SECONDS))
     {
      Print("TradeOS could not start its timer.");
      return(INIT_FAILED);
     }
   Show("Connecting to TradeOS.");
   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   EventKillTimer();
   Comment("");
  }

void OnTick()
  {
//--- nothing depends on the price
  }

void OnTradeTransaction(const MqlTradeTransaction &trans,const MqlTradeRequest &request,const MqlTradeResult &result)
  {
   if(trans.type!=TRADE_TRANSACTION_DEAL_ADD)
      return;
   g_quiet_at=GetTickCount64()+SETTLE_MS;
   if(g_look_at>g_quiet_at)
      g_look_at=g_quiet_at;
  }

void OnTimer()
  {
   if(TerminalInfoInteger(TERMINAL_CONNECTED)==0 || AccountInfoInteger(ACCOUNT_LOGIN)==0)
     {
      Show("Waiting for the connection to your broker.");
      return;
     }
   RememberStops();
   ulong now=GetTickCount64();
   if(now<g_wait_until)
      return;
   if(!g_started)
     {
      Start();
      return;
     }
//--- a robot that trades every second does not hold the look back for good
   if(g_queue_at>=g_queue_total && now>=g_look_at && (now>=g_quiet_at || now>=g_look_at+LOOK_MS))
      Look();
   if(g_queue_at<g_queue_total)
      SendNext();
   else
      if(now>=g_report_at)
         Report();
  }

//+------------------------------------------------------------------+
//| What goes to TradeOS                                             |
//+------------------------------------------------------------------+
//--- the first message: TradeOS answers from which moment to send
void Start()
  {
   string answer="";
   if(!Send(true,0,"","",answer))
      return;
   long from=StringToInteger(Field(answer,"from"));
   if(from<=0)
     {
      Pause(120,"TradeOS gave an answer this file does not know. Get a new file from the TradeOS site.");
      return;
     }
   g_from=(datetime)from;
   g_started=true;
   g_look_at=0;
   ShowConnected();
  }

//--- nothing closed for a while: say that the connection is alive
void Report()
  {
   string answer="";
   if(Send(false,0,"","",answer))
      ShowConnected();
  }

//--- the positions that closed and were not sent yet, in the order they closed
void Look()
  {
   g_look_at=GetTickCount64()+LOOK_MS;
   g_exits_total=0;
   g_queue_total=0;
   g_queue_at=0;
   if(!HistorySelect(g_from,TimeTradeServer()+7*DAY_SECONDS))
      return;
   int total=HistoryDealsTotal();
   int found=0;
   ArrayResize(g_exits,total);
   for(int i=0; i<total; i++)
     {
      ulong deal=HistoryDealGetTicket(i);
      if(deal==0)
         continue;
      long kind=HistoryDealGetInteger(deal,DEAL_ENTRY);
      if(kind!=DEAL_ENTRY_OUT && kind!=DEAL_ENTRY_INOUT && kind!=DEAL_ENTRY_OUT_BY)
         continue;
      long type=HistoryDealGetInteger(deal,DEAL_TYPE);
      if(type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL)
         continue;
      long position=HistoryDealGetInteger(deal,DEAL_POSITION_ID);
      if(position<=0 || WasSent((long)deal))
         continue;
      g_exits[found][0]=position;
      g_exits[found][1]=HistoryDealGetInteger(deal,DEAL_TIME);
      g_exits[found][2]=(long)deal;
      g_exits[found][3]=kind;
      found++;
     }
   ArrayResize(g_exits,found);
   ArrayResize(g_queue,found);
   g_exits_total=found;
   if(found==0)
      return;
//--- one line per position, with the time of its last close
   ArraySort(g_exits);
   int at=0;
   while(at<found)
     {
      long position=g_exits[at][0];
      long last=0;
      bool turned=false;
      while(at<found && g_exits[at][0]==position)
        {
         if(g_exits[at][1]>last)
            last=g_exits[at][1];
         if(g_exits[at][3]==DEAL_ENTRY_INOUT)
            turned=true;
         at++;
        }
      //--- a position that is only partly closed waits for the rest
      if(!turned && IsOpen(position))
         continue;
      g_queue[g_queue_total][0]=last;
      g_queue[g_queue_total][1]=position;
      g_queue_total++;
     }
   ArrayResize(g_queue,g_queue_total);
   if(g_queue_total>1)
      ArraySort(g_queue);
  }

//--- the next positions in the queue, as one message
void SendNext()
  {
   string positions="";
   string names[];
   int taken=0;
   while(g_queue_at+taken<g_queue_total && taken<BATCH_POSITIONS)
     {
      string item=PositionText(g_queue[g_queue_at+taken][1],names);
      if(taken>0)
        {
         if(StringLen(positions)+StringLen(item)>BATCH_CHARS)
            break;
         positions+=",";
        }
      positions+=item;
      taken++;
     }
   string answer="";
   if(!Send(false,g_queue[g_queue_at+taken-1][0],positions,SymbolsText(names),answer))
      return;
   g_added+=(int)StringToInteger(Field(answer,"added"));
//--- "more": TradeOS took a part of this message and asks for it once again
   if(Field(answer,"more")!="1")
     {
      for(int i=0; i<taken; i++)
         MarkSent(g_queue[g_queue_at+i][1]);
      ArraySort(g_sent);
      g_queue_at+=taken;
     }
   if(g_queue_at<g_queue_total)
      Show("Sending your trades: "+IntegerToString(g_queue_at)+" of "+IntegerToString(g_queue_total)+".");
   else
      ShowConnected();
  }

//+------------------------------------------------------------------+
//| The history                                                      |
//+------------------------------------------------------------------+
bool WasSent(const long deal)
  {
   int total=ArraySize(g_sent);
   if(total==0)
      return(false);
   int at=ArrayBsearch(g_sent,deal);
   return(at>=0 && at<total && g_sent[at]==deal);
  }

void MarkSent(const long position)
  {
   for(int i=0; i<g_exits_total; i++)
     {
      if(g_exits[i][0]!=position)
         continue;
      int size=ArraySize(g_sent);
      ArrayResize(g_sent,size+1,1000);
      g_sent[size]=g_exits[i][2];
     }
   if(!IsOpen(position))
      GlobalVariableDel(STOP_PREFIX+IntegerToString(position));
  }

bool IsOpen(const long position)
  {
   for(int i=PositionsTotal()-1; i>=0; i--)
     {
      if(PositionGetTicket(i)==0)
         continue;
      if(PositionGetInteger(POSITION_IDENTIFIER)==position)
         return(true);
     }
   return(false);
  }

//--- A stop that was added after the entry, and moved later, is in no record.
//--- The first one seen is kept: it is the risk the trade was taken with.
void RememberStops()
  {
   for(int i=PositionsTotal()-1; i>=0; i--)
     {
      if(PositionGetTicket(i)==0)
         continue;
      double stop=PositionGetDouble(POSITION_SL);
      if(stop<=0.0)
         continue;
      string name=STOP_PREFIX+IntegerToString(PositionGetInteger(POSITION_IDENTIFIER));
      if(GlobalVariableGet(name)<=0.0)
         GlobalVariableSet(name,stop);
     }
  }

//+------------------------------------------------------------------+
//| Text                                                             |
//+------------------------------------------------------------------+
string PositionText(const long position,string &names[])
  {
   string symbol="";
   string deals="";
   int count=0;
   if(HistorySelectByPosition(position))
     {
      int total=HistoryDealsTotal();
      for(int i=0; i<total; i++)
        {
         ulong deal=HistoryDealGetTicket(i);
         if(deal==0)
            continue;
         long type=HistoryDealGetInteger(deal,DEAL_TYPE);
         if(type!=DEAL_TYPE_BUY && type!=DEAL_TYPE_SELL)
            continue;
         count++;
         if(symbol=="")
            symbol=HistoryDealGetString(deal,DEAL_SYMBOL);
         if(count>1)
            deals+=",";
         deals+=DealText(deal,type);
        }
     }
//--- too many deals for one trade: sent without them, so TradeOS can count it
   if(count>MAX_DEALS)
      deals="";
   if(symbol!="")
      AddName(names,symbol);
   double stop=GlobalVariableGet(STOP_PREFIX+IntegerToString(position));
   return("{\"id\":\""+IntegerToString(position)+"\",\"symbol\":"+Quoted(symbol)
          +",\"stop\":"+Number(stop)+",\"deals\":["+deals+"]}");
  }

string DealText(const ulong deal,const long type)
  {
   return("{\"deal\":\""+IntegerToString((long)deal)+"\""
          +",\"time\":"+IntegerToString(HistoryDealGetInteger(deal,DEAL_TIME))
          +",\"type\":\""+(type==DEAL_TYPE_BUY ? "buy" : "sell")+"\""
          +",\"entry\":\""+EntryName(HistoryDealGetInteger(deal,DEAL_ENTRY))+"\""
          +",\"volume\":"+Number(HistoryDealGetDouble(deal,DEAL_VOLUME))
          +",\"price\":"+Number(HistoryDealGetDouble(deal,DEAL_PRICE))
          +",\"sl\":"+Number(HistoryDealGetDouble(deal,DEAL_SL))
          +",\"tp\":"+Number(HistoryDealGetDouble(deal,DEAL_TP))
          +",\"commission\":"+Number(HistoryDealGetDouble(deal,DEAL_COMMISSION))
          +",\"fee\":"+Number(HistoryDealGetDouble(deal,DEAL_FEE))
          +",\"swap\":"+Number(HistoryDealGetDouble(deal,DEAL_SWAP))
          +",\"profit\":"+Number(HistoryDealGetDouble(deal,DEAL_PROFIT))
          +",\"reason\":\""+ReasonName(HistoryDealGetInteger(deal,DEAL_REASON))+"\"}");
  }

string EntryName(const long kind)
  {
   if(kind==DEAL_ENTRY_IN)
      return("in");
   if(kind==DEAL_ENTRY_OUT)
      return("out");
   if(kind==DEAL_ENTRY_INOUT)
      return("inout");
   if(kind==DEAL_ENTRY_OUT_BY)
      return("out_by");
   return("other");
  }

string ReasonName(const long reason)
  {
   if(reason==DEAL_REASON_SL)
      return("sl");
   if(reason==DEAL_REASON_TP)
      return("tp");
   if(reason==DEAL_REASON_SO)
      return("so");
   if(reason==DEAL_REASON_EXPERT)
      return("expert");
   if(reason==DEAL_REASON_CLIENT)
      return("client");
   if(reason==DEAL_REASON_MOBILE)
      return("mobile");
   if(reason==DEAL_REASON_WEB)
      return("web");
   return("other");
  }

void AddName(string &names[],const string name)
  {
   int size=ArraySize(names);
   for(int i=0; i<size; i++)
      if(names[i]==name)
         return;
   ArrayResize(names,size+1);
   names[size]=name;
  }

string SymbolsText(string &names[])
  {
   string text="";
   int size=ArraySize(names);
   for(int i=0; i<size; i++)
     {
      if(i>0)
         text+=",";
      text+="{\"name\":"+Quoted(names[i])
            +",\"digits\":"+IntegerToString(SymbolInfoInteger(names[i],SYMBOL_DIGITS))
            +",\"contract\":"+Number(SymbolInfoDouble(names[i],SYMBOL_TRADE_CONTRACT_SIZE))
            +",\"tick\":"+Number(SymbolInfoDouble(names[i],SYMBOL_TRADE_TICK_SIZE))
            +",\"tickValue\":"+Number(SymbolInfoDouble(names[i],SYMBOL_TRADE_TICK_VALUE))
            +",\"profit\":"+Quoted(SymbolInfoString(names[i],SYMBOL_CURRENCY_PROFIT))+"}";
     }
   return(text);
  }

string AccountText()
  {
   string mode="demo";
   if(AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_REAL)
      mode="real";
   return("{\"login\":\""+IntegerToString(AccountInfoInteger(ACCOUNT_LOGIN))+"\""
          +",\"server\":"+Quoted(AccountInfoString(ACCOUNT_SERVER))
          +",\"company\":"+Quoted(AccountInfoString(ACCOUNT_COMPANY))
          +",\"currency\":"+Quoted(AccountInfoString(ACCOUNT_CURRENCY))
          +",\"mode\":\""+mode+"\"}");
  }

string Number(const double value)
  {
   if(!MathIsValidNumber(value))
      return("0");
   return(DoubleToString(value,8));
  }

string Quoted(string text)
  {
   StringReplace(text,"\\","\\\\");
   StringReplace(text,"\"","\\\"");
   StringReplace(text,"\r"," ");
   StringReplace(text,"\n"," ");
   StringReplace(text,"\t"," ");
   return("\""+text+"\"");
  }

//+------------------------------------------------------------------+
//| The connection                                                   |
//+------------------------------------------------------------------+
bool Send(const bool start,const long done,const string positions,const string symbols,string &answer)
  {
   string body="{\"program\":\""+TRADEOS_PROGRAM+"\",\"start\":"+(start ? "true" : "false")
               +",\"account\":"+AccountText()
               +",\"time\":{\"broker\":"+IntegerToString((long)TimeTradeServer())+",\"utc\":"+IntegerToString((long)TimeGMT())+"}"
               +",\"done\":"+IntegerToString(done)
               +",\"symbols\":["+symbols+"],\"positions\":["+positions+"]}";
   string headers="Authorization: Bearer "+TRADEOS_KEY+"\r\nContent-Type: application/json\r\n";
   string received="";
   char   data[];
   char   result[];
//--- the copy ends with a zero that is not part of the text
   int bytes=StringToCharArray(body,data,0,WHOLE_ARRAY,CP_UTF8);
   if(bytes>0)
      ArrayResize(data,bytes-1);
   ResetLastError();
   int status=WebRequest("POST",TRADEOS_ADDRESS+"/api/v1/mt5/sync",headers,TIMEOUT_MS,data,result,received);
   if(status==-1)
     {
      NoAnswer(GetLastError());
      return(false);
     }
   g_failures=0;
   answer=CharArrayToString(result,0,WHOLE_ARRAY,CP_UTF8);
   if(status==200 && Field(answer,"ok")=="1")
     {
      g_report_at=GetTickCount64()+REPORT_MS;
      return(true);
     }
   int wait=(int)StringToInteger(Field(answer,"wait"));
   string message=Field(answer,"message");
   if(message=="")
      message="TradeOS answered with code "+IntegerToString(status)+". Trying again soon.";
   Pause(wait>=10 ? wait : 120,message);
   return(false);
  }

void NoAnswer(const int error)
  {
   if(error==NOT_ALLOWED)
     {
      Pause(10,"One step left. In Tools > Options > Expert Advisors,\nturn on \"Allow WebRequest for listed URL\" and add:\n"+TRADEOS_ADDRESS);
      return;
     }
   if(g_failures<5)
      g_failures++;
   string message="No connection to TradeOS right now (error "+IntegerToString(error)+"). Trying again soon.";
//--- some builds of MetaTrader cannot open a secure connection to a site like this one
   if(g_failures>=3)
      message+="\nIf this stays, update MetaTrader: Help > Check Desktop Updates > Latest Release Version.";
   Pause(10*(1<<g_failures),message);
  }

//--- one line of the answer: name=value
string Field(const string text,const string name)
  {
   string rows[];
   int total=StringSplit(text,'\n',rows);
   for(int i=0; i<total; i++)
      if(StringFind(rows[i],name+"=")==0)
         return(StringSubstr(rows[i],StringLen(name)+1));
   return("");
  }

void Pause(const int seconds,const string message)
  {
   g_wait_until=GetTickCount64()+(ulong)seconds*1000;
   Show(message);
  }

void ShowConnected()
  {
   Show("Connected. The trades you close go to your journal by themselves.");
  }

void Show(const string message)
  {
   string text="TradeOS\n"+message;
   if(g_added>0)
      text+="\nTrades added since it started: "+IntegerToString(g_added);
   Comment(text);
   if(message==g_shown)
      return;
   g_shown=message;
//--- a long message has lines on the chart, and is one line in the log
   string line=message;
   StringReplace(line,"\n"," ");
   Print("TradeOS: ",line);
  }
//+------------------------------------------------------------------+
