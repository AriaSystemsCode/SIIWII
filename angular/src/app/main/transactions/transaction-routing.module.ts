import { NgModule } from '@angular/core';
import { Routes, RouterModule } from '@angular/router';
import { AppTransactionsBrowseComponent } from './appTransactions/appTransBrowse/appTransBrowse.component';
import { PmprjdtGanttComponent } from './pmprjdt-gantt/pmprjdt-gantt.component';




const routes: Routes = [


      // { path: 'appTransactions/MyTransactions', component: AppTransactionsBrowseComponent, },
      { path: 'appTransactions/MyTransactions', component: PmprjdtGanttComponent, },
      
];


@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class TransactioRoutingModule { }
